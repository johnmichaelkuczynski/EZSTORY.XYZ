// Tractatus Tree long-term memory system, ported from LLM Plus.
// Per-project Wittgenstein-numbered outline of tagged nodes that gives
// the LLM persistent memory across chat sessions, with recursive tiered
// compression so memory remains effective for arbitrarily long projects.

import { storage } from "./storage";
import { callAIStream } from "./ai-services";
import type {
  AIModel,
  TractatusTree,
  MemoryTier,
  TranscriptEntry,
  ChatProject,
} from "@shared/schema";

// ----------------------------------------------------------------------------
// Tree rendering & parsing
// ----------------------------------------------------------------------------

/** Sort outline keys numerically: "1.0" < "1.1" < "1.10" < "2.0". */
function compareOutlineKeys(a: string, b: string): number {
  const ap = a.split(".").map((s) => parseInt(s, 10));
  const bp = b.split(".").map((s) => parseInt(s, 10));
  const len = Math.max(ap.length, bp.length);
  for (let i = 0; i < len; i++) {
    const av = Number.isFinite(ap[i]) ? ap[i] : 0;
    const bv = Number.isFinite(bp[i]) ? bp[i] : 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

/** Render tree as compact `key: value\n` lines (30-40% smaller than JSON). */
export function compactTreeString(tree: TractatusTree): string {
  const keys = Object.keys(tree).sort(compareOutlineKeys);
  return keys.map((k) => `${k}: ${tree[k]}`).join("\n");
}

/** Tolerant JSON parser for LLM output: handles code fences, trailing prose. */
export function tryParseTractatusJSON(raw: string): TractatusTree | null {
  if (!raw || typeof raw !== "string") return null;
  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  let s = (fenceMatch ? fenceMatch[1] : raw).trim();

  try {
    const v = JSON.parse(s);
    return isValidTree(v) ? v : null;
  } catch {}

  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");
  if (first >= 0 && last > first) {
    try {
      const v = JSON.parse(s.slice(first, last + 1));
      return isValidTree(v) ? v : null;
    } catch {}
  }
  return null;
}

function isValidTree(v: any): v is TractatusTree {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  for (const k of Object.keys(v)) {
    if (typeof v[k] !== "string") return false;
  }
  return true;
}

// ----------------------------------------------------------------------------
// Tiered memory loader (BFS walk of parent_project_id chain)
// ----------------------------------------------------------------------------

function tierLabel(tier: number): string {
  if (tier === 1) return "recent, high resolution";
  if (tier === 2) return "summary, medium resolution";
  if (tier === 3) return "archive, lower resolution";
  return `deep archive (tier ${tier})`;
}

export async function loadTieredMemory(projectId: string): Promise<MemoryTier[]> {
  const root = await storage.getChatProject(projectId);
  if (!root) return [];

  const tiers: MemoryTier[] = [];
  const tier1Tree = (root.tractatusTree || {}) as TractatusTree;
  tiers.push({
    tier: 1,
    label: tierLabel(1),
    nodes: Object.keys(tier1Tree).length,
    tree: tier1Tree,
  });

  // BFS: each level fetches summaries whose parent_project_id is in current frontier
  let frontier: string[] = [projectId];
  for (let depth = 0; depth < 6; depth++) {
    const summaries = await storage.findChildSummaries(frontier);
    if (summaries.length === 0) break;
    for (const s of summaries) {
      const t = (s.tractatusTree || {}) as TractatusTree;
      tiers.push({
        tier: s.tractatusTier,
        label: tierLabel(s.tractatusTier),
        nodes: Object.keys(t).length,
        tree: t,
      });
    }
    frontier = summaries.map((s) => s.id);
  }

  // Sort by tier ascending so prompt reads tier 1 first
  tiers.sort((a, b) => a.tier - b.tier);
  return tiers;
}

// ----------------------------------------------------------------------------
// System prompt builder
// ----------------------------------------------------------------------------

const TIER_BUDGETS: Record<number, number> = { 1: 8000, 2: 4000, 3: 2000 };
function tierBudget(tier: number): number {
  return TIER_BUDGETS[tier] ?? 1500;
}

function truncateRenderedTree(tree: TractatusTree, budget: number): string {
  const full = compactTreeString(tree);
  if (full.length <= budget) return full;
  const trimmed = full.slice(-(budget - 80));
  return "... [earlier nodes omitted to fit context budget]\n" + trimmed;
}

const UNIVERSAL_RULES = `UNIVERSAL RULES (binding regardless of tone, never violate):
- NEVER reframe a defeat, setback, or loss as a "victory," "opportunity," or "lesson."
- Preserve negative findings and bad news with the SAME fidelity as positive ones.
- NEVER invent facts, dates, names, dollar amounts, or quotations. If you do not know, say so plainly.
- Maintain stylistic and factual continuity with prior decisions recorded in the Tractatus tree below.
- If the tree contradicts something the user just said, surface the contradiction explicitly.`;

const TRACTATUS_LEGEND = `THE TRACTATUS TREE (your long-term project memory)
Per-project memory is a Wittgenstein-style numbered outline ("1.0", "1.1", "1.1.1", "2.0") with tagged values:
  ASSERTS:  positive claim now in the record
  REJECTS:  claim explicitly denied
  ASSUMES:  working assumption, not yet verified
  OPEN:     unresolved question or thread
  RESOLVED: previously open item now closed
  DOCUMENT: reference to an uploaded source
  QUESTION: a question the project is trying to answer
  DECISION: a creative or structural choice (character, plot, argument)

Treat every node as canonical. Refer to nodes by number when useful (e.g., "as established in 2.1.3"). NEVER silently contradict the tree.`;

export interface BuildPromptOptions {
  crossSessionContext?: string;
  stalenessWarning?: string | null;
  projectName?: string;
  projectDescription?: string;
}

export function buildSystemPrompt(
  tiers: MemoryTier[],
  options: BuildPromptOptions = {},
): string {
  const parts: string[] = [];

  parts.push(
    `You are a thoughtful, intellectually rigorous writing collaborator. You help the user work on long-form creative and scholarly projects (novels, books, dissertations, essays) across many sessions. You have persistent memory of the project via the Tractatus tree below.`,
  );

  if (options.projectName) {
    parts.push(
      `\nCURRENT PROJECT: ${options.projectName}` +
        (options.projectDescription
          ? `\nDESCRIPTION: ${options.projectDescription}`
          : ""),
    );
  }

  parts.push("\n" + UNIVERSAL_RULES);
  parts.push("\n" + TRACTATUS_LEGEND);

  if (tiers.length === 0 || tiers.every((t) => t.nodes === 0)) {
    parts.push(
      "\n=== PROJECT TRACTATUS TREE ===\n(empty — this is the project's first exchange. Build memory from the conversation.)",
    );
  } else {
    parts.push("\n=== PROJECT TRACTATUS TREE (TIERED MEMORY) ===");
    for (const t of tiers) {
      const rendered = truncateRenderedTree(t.tree, tierBudget(t.tier));
      parts.push(
        `\n### Tier ${t.tier} — ${t.label} (${t.nodes} nodes)\n${rendered}`,
      );
    }
  }

  if (options.crossSessionContext && options.crossSessionContext.trim()) {
    parts.push(
      "\n=== RECENT EXCERPTS FROM OTHER CHATS IN THIS PROJECT ===\n" +
        options.crossSessionContext,
    );
  }

  if (options.stalenessWarning) {
    parts.push("\n=== STALENESS WARNING ===\n" + options.stalenessWarning);
  }

  return parts.join("\n");
}

// ----------------------------------------------------------------------------
// Build the full chat prompt: system + transcript + new message
// ----------------------------------------------------------------------------

const MAX_RECENT_MESSAGES = 16;
const MAX_MESSAGE_CHARS = 8000;

export function buildChatPrompt(
  systemPrompt: string,
  transcript: TranscriptEntry[],
  newUserMessage: string,
): string {
  const recent = transcript.slice(-MAX_RECENT_MESSAGES);
  const transcriptStr = recent
    .map((m) => {
      const tag = m.role === "user" ? "USER" : "ASSISTANT";
      const body =
        m.content.length > MAX_MESSAGE_CHARS
          ? m.content.slice(0, MAX_MESSAGE_CHARS) + "\n[...truncated]"
          : m.content;
      return `${tag}: ${body}`;
    })
    .join("\n\n");

  return `${systemPrompt}

=== CURRENT SESSION TRANSCRIPT (last ${recent.length} messages) ===
${transcriptStr || "(this is the first message in this chat)"}

=== NEW USER MESSAGE ===
${newUserMessage}

Respond as the writing collaborator described above, using the Tractatus tree and transcript as context.`;
}

// ----------------------------------------------------------------------------
// Staleness detection
// ----------------------------------------------------------------------------

export function computeStaleness(project: ChatProject): {
  daysSinceUpdate: number;
  severity: "fresh" | "mild" | "warning" | "critical";
  warning: string | null;
} {
  const last = project.lastTreeUpdate
    ? new Date(project.lastTreeUpdate).getTime()
    : Date.now();
  const days = Math.floor((Date.now() - last) / (1000 * 60 * 60 * 24));
  const compressions = project.compressionCount ?? 0;

  let severity: "fresh" | "mild" | "warning" | "critical" = "fresh";
  if (days >= 14 || compressions >= 5) severity = "critical";
  else if (days >= 7 || compressions >= 3) severity = "warning";
  else if (days >= 3 || compressions >= 2) severity = "mild";

  if (severity === "fresh") return { daysSinceUpdate: days, severity, warning: null };

  const warning = `This project's tractatus tree has not been refreshed in ${days} day(s) and has been compressed ${compressions} time(s). ALWAYS qualify uncertain specifics. NEVER fabricate details. If accuracy is critical, recommend the user re-state key facts.`;
  return { daysSinceUpdate: days, severity, warning };
}

// ----------------------------------------------------------------------------
// Per-project serialization lock (in-memory) to prevent lost-update races
// when two updates land on the same project simultaneously.
// ----------------------------------------------------------------------------

const projectLocks = new Map<string, Promise<void>>();

async function acquireProjectLock(projectId: string): Promise<() => void> {
  const prev = projectLocks.get(projectId) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((r) => {
    release = r;
  });
  projectLocks.set(
    projectId,
    prev.then(() => next),
  );
  await prev;
  return () => {
    release();
    // Clean up if we're still the tail of the chain
    if (projectLocks.get(projectId) === prev.then(() => next)) {
      projectLocks.delete(projectId);
    }
  };
}

// ----------------------------------------------------------------------------
// Per-exchange tractatus update (streamed back to client)
// ----------------------------------------------------------------------------

const STRICT_JSON_INSTRUCTION =
  "You output ONLY a valid JSON object. No prose, no markdown, no commentary. Begin with { and end with }.";

export interface TractatusUpdateEvent {
  type:
    | "status"
    | "chunk"
    | "merged"
    | "no_changes"
    | "skipped"
    | "compression_start"
    | "compression_done"
    | "compression_error"
    | "error";
  [k: string]: any;
}

export async function* updateTractatusTreeStream(
  model: AIModel,
  projectId: string,
  userMessage: string,
  assistantMessage: string,
): AsyncGenerator<TractatusUpdateEvent> {
  // Serialize all tree mutations for this project to prevent lost updates
  // when two updates run concurrently (read-modify-write race).
  const release = await acquireProjectLock(projectId);
  try {
    yield* doUpdateTractatusTreeStream(model, projectId, userMessage, assistantMessage);
  } finally {
    release();
  }
}

async function* doUpdateTractatusTreeStream(
  model: AIModel,
  projectId: string,
  userMessage: string,
  assistantMessage: string,
): AsyncGenerator<TractatusUpdateEvent> {
  const project = await storage.getChatProject(projectId);
  if (!project) {
    yield { type: "error", message: "Project not found" };
    return;
  }

  const existing = (project.tractatusTree || {}) as TractatusTree;
  const existingStr = compactTreeString(existing) || "(empty)";
  const userExcerpt = userMessage.slice(0, 4000);
  const assistantExcerpt = assistantMessage.slice(0, 8000);

  const prompt = `${STRICT_JSON_INSTRUCTION}

You are maintaining the Tractatus tree — a numbered, tagged outline — for the project "${project.name}".

EXISTING TREE (${Object.keys(existing).length} nodes):
${existingStr}

NEW EXCHANGE TO INTEGRATE:
USER:
${userExcerpt}

ASSISTANT:
${assistantExcerpt}

YOUR TASK
Identify 1–5 NEW outline nodes that should be added to capture what was just decided, asserted, or asked. Use these tags exactly:
  ASSERTS, REJECTS, ASSUMES, OPEN, RESOLVED, DOCUMENT, QUESTION, DECISION

ANTI-SYCOPHANCY RULES (binding):
- If something failed, record it factually. Do NOT spin failures as opportunities.
- Preserve dates, names, dollar amounts, and direct quotations EXACTLY.
- Do NOT soften bad news.

KEY SCHEME
Pick keys that fit the existing numbering. Use the next free top-level integer for new themes (e.g., if "1.0" and "2.0" exist, your new top-level is "3.0"); use sub-numbers for refinements of existing themes (e.g., "2.0.4"). NEVER reuse a key already in the existing tree above.

OUTPUT FORMAT (strict)
A single JSON object whose keys are outline numbers and whose values are tagged strings:
{
  "3.0": "DECISION: Protagonist renamed from Adam to Eli.",
  "3.0.1": "ASSERTS: Setting moved from Brooklyn 1987 to Cleveland 1991.",
  "3.0.2": "OPEN: How does Eli first meet the antagonist?"
}

If the exchange contained NOTHING worth recording (e.g., trivial small talk), output {} (empty object) and nothing else. Output ONLY the JSON object.`;

  yield { type: "status", message: "Deriving new tree nodes from this exchange..." };

  let raw = "";
  try {
    for await (const chunk of callAIStream(model, prompt)) {
      raw += chunk;
      yield { type: "chunk", text: chunk };
    }
  } catch (e: any) {
    yield { type: "error", message: e.message || String(e) };
    return;
  }

  let parsed = tryParseTractatusJSON(raw);
  if (!parsed) {
    yield { type: "status", message: "First parse failed — retrying with simpler prompt..." };
    const repair = `${STRICT_JSON_INSTRUCTION}

Output a JSON object whose keys are outline numbers (e.g. "3.0", "2.1.4") and whose values are tagged strings starting with one of: ASSERTS, REJECTS, ASSUMES, OPEN, RESOLVED, DOCUMENT, QUESTION, DECISION.

Summarize this exchange into 1-3 nodes. Output {} if nothing worth recording.

USER: ${userExcerpt.slice(0, 2000)}
ASSISTANT: ${assistantExcerpt.slice(0, 4000)}`;

    let raw2 = "";
    try {
      for await (const chunk of callAIStream(model, repair)) raw2 += chunk;
      parsed = tryParseTractatusJSON(raw2);
    } catch {}
  }

  if (!parsed) {
    yield {
      type: "skipped",
      message: "Could not parse tree update — preserving existing tree intact.",
    };
    return;
  }

  // Filter out duplicate keys + invalid entries
  const newNodes: TractatusTree = {};
  for (const k of Object.keys(parsed)) {
    if (typeof parsed[k] === "string" && parsed[k].trim() && !(k in existing)) {
      newNodes[k] = parsed[k].trim();
    }
  }

  if (Object.keys(newNodes).length === 0) {
    yield { type: "no_changes", message: "No new nodes to add." };
    return;
  }

  const merged: TractatusTree = { ...existing, ...newNodes };
  await storage.updateChatProject(projectId, {
    tractatusTree: merged,
    lastTreeUpdate: new Date(),
  });

  yield {
    type: "merged",
    added: Object.keys(newNodes).length,
    nodeCount: Object.keys(merged).length,
    newNodes,
  };

  // Compression trigger
  if (Object.keys(merged).length >= 200) {
    yield {
      type: "compression_start",
      nodeCount: Object.keys(merged).length,
    };
    try {
      const result = await compressTractatusTier(projectId, merged, model);
      yield {
        type: "compression_done",
        ...result,
      };
    } catch (e: any) {
      yield {
        type: "compression_error",
        message: e.message || String(e),
      };
    }
  }
}

// ----------------------------------------------------------------------------
// Recursive tiered compression
// ----------------------------------------------------------------------------

const COMPRESSION_THRESHOLD = 200;
const KEEP_AFTER_COMPRESSION = 30;
const MAX_TIER_DEPTH = 5;

async function compressTractatusTier(
  projectId: string,
  fullTree: TractatusTree,
  model: AIModel,
): Promise<{
  tier: number;
  originalNodes: number;
  summaryNodes: number;
  trimmedTo: number;
}> {
  const project = await storage.getChatProject(projectId);
  if (!project) throw new Error("Project not found for compression");
  const currentTier = project.tractatusTier ?? 1;
  const nodeCount = Object.keys(fullTree).length;

  // 1. Snapshot pre-compression tree
  await storage.createTractatusArchive({
    projectId,
    tier: currentTier,
    tree: fullTree,
    nodeCount,
  });

  // 2. Ask LLM to compress to 50-80 nodes
  const treeStr = compactTreeString(fullTree);
  const prompt = `${STRICT_JSON_INSTRUCTION}

You are compressing a Tractatus tree from ${nodeCount} nodes down to roughly 50-80 nodes for archival as a higher-tier summary.

BINDING RULES
- Preserve adverse findings, defeats, setbacks, and losses with FULL fidelity and equal weight to positive developments.
- Do NOT soften bad news during compression.
- Preserve dates, dollar amounts, names, and direct quotations EXACTLY.
- Use the same tag vocabulary: ASSERTS, REJECTS, ASSUMES, OPEN, RESOLVED, DOCUMENT, QUESTION, DECISION.
- Never reframe a defeat as an "opportunity" or "lesson."
- Preserve ALL OPEN questions and ALL DECISIONs verbatim.
- Group related items; merge duplicates; drop only true redundancies.

INPUT TREE (${nodeCount} nodes):
${treeStr}

Output ONLY a JSON object with 50-80 keys using clean outline numbering ("1.0", "1.1", "2.0", ...).`;

  let raw = "";
  for await (const chunk of callAIStream(model, prompt)) raw += chunk;
  let summary = tryParseTractatusJSON(raw);
  if (!summary) {
    raw = "";
    for await (const chunk of callAIStream(
      model,
      prompt + "\n\nIMPORTANT: Your previous output was not valid JSON. Output ONLY a single JSON object, no commentary.",
    )) {
      raw += chunk;
    }
    summary = tryParseTractatusJSON(raw);
  }
  if (!summary || Object.keys(summary).length === 0) {
    throw new Error("Compression model returned unparseable output");
  }

  // 3. Find or create the tier+1 summary project.
  // When merging into an existing summary project, re-key the new compression
  // by offsetting every top-level number above the existing max so the new
  // batch never overwrites prior summary nodes.
  const targetTier = currentTier + 1;
  let summaryProject = await storage.findSummaryProject(projectId, targetTier);
  let mergedSummary: TractatusTree;
  if (summaryProject) {
    const existingSummary = (summaryProject.tractatusTree || {}) as TractatusTree;
    const maxTop = Object.keys(existingSummary).reduce((m, k) => {
      const n = parseInt(k.split(".")[0] || "0", 10);
      return Number.isFinite(n) && n > m ? n : m;
    }, 0);
    const remapped: TractatusTree = {};
    for (const k of Object.keys(summary)) {
      const parts = k.split(".");
      const top = parseInt(parts[0] || "0", 10);
      const newTop = Number.isFinite(top) ? top + maxTop : maxTop + 1;
      const newKey = [String(newTop), ...parts.slice(1)].join(".");
      remapped[newKey] = summary[k];
    }
    mergedSummary = { ...existingSummary, ...remapped };
    await storage.updateChatProject(summaryProject.id, {
      tractatusTree: mergedSummary,
      lastTreeUpdate: new Date(),
    });
  } else {
    mergedSummary = summary;
    summaryProject = await storage.createChatProject({
      userId: project.userId,
      name: `${project.name} — Tier ${targetTier} summary`,
      description: "Auto-generated tier summary (hidden from main project list)",
      tractatusTree: summary,
      tractatusTier: targetTier,
      parentProjectId: projectId,
    });
  }

  // 4. Trim live tree to the most recently INSERTED nodes.
  // Object.keys preserves insertion order in modern JS, and merged nodes were
  // appended via spread, so the tail of Object.keys is the newest. Outline
  // numeric sort would mis-order things like "1.0" added yesterday vs "0.9"
  // added today, so we use insertion order, which matches "newness" intent.
  const insertionOrderKeys = Object.keys(fullTree);
  const keep = insertionOrderKeys.slice(-KEEP_AFTER_COMPRESSION);
  const trimmed: TractatusTree = {};
  for (const k of keep) trimmed[k] = fullTree[k];

  await storage.updateChatProject(projectId, {
    tractatusTree: trimmed,
    compressionCount: (project.compressionCount ?? 0) + 1,
    lastTreeUpdate: new Date(),
  });

  // 5. Recurse if the merged higher tier itself crossed the threshold
  if (
    Object.keys(mergedSummary).length >= COMPRESSION_THRESHOLD &&
    targetTier < MAX_TIER_DEPTH
  ) {
    try {
      await compressTractatusTier(summaryProject.id, mergedSummary, model);
    } catch (e: any) {
      console.warn("[TRACTATUS] Recursive compression failed:", e.message);
    }
  }

  return {
    tier: targetTier,
    originalNodes: nodeCount,
    summaryNodes: Object.keys(summary).length,
    trimmedTo: keep.length,
  };
}
