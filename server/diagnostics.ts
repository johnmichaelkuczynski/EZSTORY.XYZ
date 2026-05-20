import { storage } from "./storage";
import { callAIStream, type AIModel } from "./ai-services";
import { db } from "./db";
import { sql } from "drizzle-orm";
import { updateTractatusTreeStream } from "./tractatus";

export type CheckStatus = "running" | "pass" | "fail" | "warn";

export interface CheckEvent {
  type: "check_start" | "check_done" | "summary" | "log";
  id?: string;
  group?: string;
  label?: string;
  status?: CheckStatus;
  detail?: string;
  durationMs?: number;
  passed?: number;
  failed?: number;
  warned?: number;
  total?: number;
}

interface CheckDef {
  id: string;
  group: string;
  label: string;
  run: () => Promise<{ status: Exclude<CheckStatus, "running">; detail: string }>;
}

const REQUIRED_SECRETS = [
  "DATABASE_URL",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "DEEPSEEK_API_KEY",
  "PERPLEXITY_API_KEY",
];

const OPTIONAL_SECRETS = ["SESSION_SECRET"];

async function pingModel(model: AIModel): Promise<{ chars: number; firstChunkMs: number }> {
  const start = Date.now();
  let firstChunkMs = -1;
  let chars = 0;
  const prompt =
    "Reply with exactly the three letters: OK. No punctuation, no other characters.";
  for await (const chunk of callAIStream(model, prompt)) {
    if (firstChunkMs < 0) firstChunkMs = Date.now() - start;
    chars += chunk.length;
    if (chars > 200) break; // safety cap
  }
  return { chars, firstChunkMs };
}

function buildChecks(): CheckDef[] {
  return [
    // ---------- Group 1: Environment ----------
    {
      id: "env-required",
      group: "Environment",
      label: "Required secrets present",
      run: async () => {
        const missing = REQUIRED_SECRETS.filter((k) => !process.env[k]);
        if (missing.length === 0) {
          return {
            status: "pass",
            detail: `All ${REQUIRED_SECRETS.length} required secrets present.`,
          };
        }
        return {
          status: "fail",
          detail: `Missing: ${missing.join(", ")}`,
        };
      },
    },
    {
      id: "env-optional",
      group: "Environment",
      label: "Optional secrets present (sessions)",
      run: async () => {
        const missing = OPTIONAL_SECRETS.filter((k) => !process.env[k]);
        if (missing.length === 0)
          return { status: "pass", detail: `All ${OPTIONAL_SECRETS.length} optional secrets present.` };
        return {
          status: "warn",
          detail: `Missing (non-critical): ${missing.join(", ")}`,
        };
      },
    },

    // ---------- Group 2: Database ----------
    {
      id: "db-connect",
      group: "Database",
      label: "PostgreSQL connectivity (SELECT 1)",
      run: async () => {
        const r = await db.execute(sql`SELECT 1 as ok`);
        const ok = (r as any).rows?.[0]?.ok ?? (r as any)[0]?.ok;
        if (Number(ok) === 1) return { status: "pass", detail: "Database responded to SELECT 1." };
        return { status: "fail", detail: `Unexpected result: ${JSON.stringify(r)}` };
      },
    },
    {
      id: "db-tables",
      group: "Database",
      label: "Required tables exist",
      run: async () => {
        const required = [
          "users",
          "chat_projects",
          "chat_sessions",
          "tractatus_archives",
          "coherence_jobs",
          "coherence_chunks",
        ];
        const r: any = await db.execute(
          sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
        );
        const rows = r.rows ?? r;
        const present = new Set(rows.map((row: any) => row.table_name));
        const missing = required.filter((t) => !present.has(t));
        if (missing.length === 0)
          return { status: "pass", detail: `Found all ${required.length} required tables.` };
        return { status: "fail", detail: `Missing tables: ${missing.join(", ")}` };
      },
    },

    // ---------- Group 3: Storage CRUD ----------
    {
      id: "storage-crud",
      group: "Storage",
      label: "Project / session CRUD round-trip",
      run: async () => {
        const user = await storage.getUserByUsername("jmk");
        if (!user) return { status: "fail", detail: "Single user 'jmk' not found." };
        const proj = await storage.createChatProject({
          userId: user.id,
          name: "__diagnostic_temp__",
          description: "auto-created by diagnostic; safe to delete",
        });
        try {
          const got = await storage.getChatProject(proj.id);
          if (!got || got.id !== proj.id) throw new Error("getChatProject mismatch");

          const sess = await storage.createChatSession({
            projectId: proj.id,
            title: "diag",
          });
          await storage.appendToTranscript(sess.id, [
            { role: "user", content: "ping", ts: Date.now() },
            { role: "assistant", content: "pong", ts: Date.now() },
          ]);
          const sessGot = await storage.getChatSession(sess.id);
          const transcript = (sessGot?.transcript as any[]) || [];
          if (transcript.length !== 2)
            throw new Error(`transcript len ${transcript.length}, expected 2`);
          const sessions = await storage.listChatSessions(proj.id);
          if (!sessions.find((s) => s.id === sess.id))
            throw new Error("listChatSessions missing created session");
          return {
            status: "pass",
            detail: "Created project + session, appended transcript, read back, listed.",
          };
        } finally {
          await storage.deleteChatProject(proj.id).catch(() => {});
        }
      },
    },

    // ---------- Group 4: AI model pings ----------
    {
      id: "ai-zhi1",
      group: "AI Models",
      label: "Zhi 1 (OpenAI GPT-5) — stream ping",
      run: async () => {
        try {
          const r = await pingModel("zhi1");
          if (r.chars === 0) return { status: "fail", detail: "No output received." };
          return {
            status: "pass",
            detail: `First chunk in ${r.firstChunkMs}ms · ${r.chars} chars received.`,
          };
        } catch (e: any) {
          return { status: "fail", detail: `${e?.message || e}` };
        }
      },
    },
    {
      id: "ai-zhi2",
      group: "AI Models",
      label: "Zhi 2 (Anthropic Claude Sonnet 4) — stream ping",
      run: async () => {
        try {
          const r = await pingModel("zhi2");
          if (r.chars === 0) return { status: "fail", detail: "No output received." };
          return {
            status: "pass",
            detail: `First chunk in ${r.firstChunkMs}ms · ${r.chars} chars received.`,
          };
        } catch (e: any) {
          return { status: "fail", detail: `${e?.message || e}` };
        }
      },
    },
    {
      id: "ai-zhi3",
      group: "AI Models",
      label: "Zhi 3 (DeepSeek) — stream ping",
      run: async () => {
        try {
          const r = await pingModel("zhi3");
          if (r.chars === 0) return { status: "fail", detail: "No output received." };
          return {
            status: "pass",
            detail: `First chunk in ${r.firstChunkMs}ms · ${r.chars} chars received.`,
          };
        } catch (e: any) {
          return { status: "fail", detail: `${e?.message || e}` };
        }
      },
    },
    {
      id: "ai-zhi4",
      group: "AI Models",
      label: "Zhi 4 (Perplexity) — stream ping",
      run: async () => {
        try {
          const r = await pingModel("zhi4");
          if (r.chars === 0) return { status: "fail", detail: "No output received." };
          return {
            status: "pass",
            detail: `First chunk in ${r.firstChunkMs}ms · ${r.chars} chars received.`,
          };
        } catch (e: any) {
          return { status: "fail", detail: `${e?.message || e}` };
        }
      },
    },

    // ---------- Group 5: End-to-end Tractatus ----------
    {
      id: "tractatus-e2e",
      group: "Workspace Memory",
      label: "End-to-end: chat → tractatus update → memory written",
      run: async () => {
        const user = await storage.getUserByUsername("jmk");
        if (!user) return { status: "fail", detail: "Single user 'jmk' not found." };
        const proj = await storage.createChatProject({
          userId: user.id,
          name: "__diagnostic_e2e__",
          description: "auto-created by diagnostic; safe to delete",
        });
        try {
          const sess = await storage.createChatSession({ projectId: proj.id, title: "diag-e2e" });
          await storage.appendToTranscript(sess.id, [
            {
              role: "user",
              content: "Confirm one fact: the protagonist is named Eli.",
              ts: Date.now(),
            },
            {
              role: "assistant",
              content: "Acknowledged. The protagonist is named Eli.",
              ts: Date.now(),
            },
          ]);
          let merged = false;
          let added = 0;
          let parseFailed = false;
          for await (const ev of updateTractatusTreeStream(
            "zhi2",
            proj.id,
            "Confirm one fact: the protagonist is named Eli.",
            "Acknowledged. The protagonist is named Eli.",
          )) {
            if (ev.type === "merged") {
              merged = true;
              added = (ev as any).added ?? 0;
            } else if (ev.type === "skipped") {
              parseFailed = true;
            } else if (ev.type === "error") {
              return { status: "fail", detail: `tractatus error: ${(ev as any).message}` };
            }
          }
          const after = await storage.getChatProject(proj.id);
          const tree = (after?.tractatusTree as any) || {};
          const nodes = Object.keys(tree).length;
          if (merged && nodes > 0)
            return {
              status: "pass",
              detail: `Merged ${added} new node(s); tree size ${nodes}.`,
            };
          if (parseFailed)
            return {
              status: "warn",
              detail: "Update ran but model output failed JSON parse (non-fatal).",
            };
          return { status: "fail", detail: "No nodes were added to the tree." };
        } finally {
          await storage.deleteChatProject(proj.id).catch(() => {});
        }
      },
    },
  ];
}

export async function* runDiagnosticsStream(): AsyncGenerator<CheckEvent> {
  const checks = buildChecks();
  let passed = 0;
  let failed = 0;
  let warned = 0;
  for (const c of checks) {
    yield { type: "check_start", id: c.id, group: c.group, label: c.label };
    const start = Date.now();
    try {
      const res = await c.run();
      const durationMs = Date.now() - start;
      if (res.status === "pass") passed++;
      else if (res.status === "warn") warned++;
      else failed++;
      yield {
        type: "check_done",
        id: c.id,
        group: c.group,
        label: c.label,
        status: res.status,
        detail: res.detail,
        durationMs,
      };
    } catch (e: any) {
      const durationMs = Date.now() - start;
      failed++;
      yield {
        type: "check_done",
        id: c.id,
        group: c.group,
        label: c.label,
        status: "fail",
        detail: `Unexpected error: ${e?.message || e}`,
        durationMs,
      };
    }
  }
  yield {
    type: "summary",
    passed,
    failed,
    warned,
    total: checks.length,
  };
}
