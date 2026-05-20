import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ArrowLeft, Activity, CheckCircle2, XCircle, AlertTriangle, Loader2, Play } from "lucide-react";

type Status = "running" | "pass" | "fail" | "warn";

interface CheckRow {
  id: string;
  group: string;
  label: string;
  status: Status;
  detail?: string;
  durationMs?: number;
}

interface Summary {
  passed: number;
  failed: number;
  warned: number;
  total: number;
}

const STATUS_STYLES: Record<Status, string> = {
  running: "text-blue-500",
  pass: "text-emerald-500",
  fail: "text-red-500",
  warn: "text-amber-500",
};

function StatusIcon({ status }: { status: Status }) {
  const cls = `h-5 w-5 ${STATUS_STYLES[status]}`;
  if (status === "running") return <Loader2 className={`${cls} animate-spin`} />;
  if (status === "pass") return <CheckCircle2 className={cls} />;
  if (status === "warn") return <AlertTriangle className={cls} />;
  return <XCircle className={cls} />;
}

export default function Diagnostic() {
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState<CheckRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runDiag = async () => {
    setRunning(true);
    setRows([]);
    setSummary(null);
    setError(null);
    try {
      const res = await fetch("/api/diagnostics/run", { method: "POST" });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6);
          if (data === "[DONE]") continue;
          let ev: any;
          try {
            ev = JSON.parse(data);
          } catch {
            continue;
          }
          if (ev.type === "check_start") {
            setRows((r) => [
              ...r,
              { id: ev.id, group: ev.group, label: ev.label, status: "running" },
            ]);
          } else if (ev.type === "check_done") {
            setRows((r) =>
              r.map((row) =>
                row.id === ev.id
                  ? {
                      ...row,
                      status: ev.status,
                      detail: ev.detail,
                      durationMs: ev.durationMs,
                    }
                  : row,
              ),
            );
          } else if (ev.type === "summary") {
            setSummary({
              passed: ev.passed,
              failed: ev.failed,
              warned: ev.warned,
              total: ev.total,
            });
          }
        }
      }
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setRunning(false);
    }
  };

  // Group rows for rendering
  const groups = rows.reduce<Record<string, CheckRow[]>>((acc, r) => {
    (acc[r.group] ||= []).push(r);
    return acc;
  }, {});
  const groupOrder = Object.keys(groups);

  const overallStatus: Status | null = summary
    ? summary.failed > 0
      ? "fail"
      : summary.warned > 0
      ? "warn"
      : "pass"
    : null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Activity className="h-6 w-6 text-emerald-500" />
            <div>
              <h1 className="text-xl font-bold" data-testid="text-title">
                System Diagnostic
              </h1>
              <p className="text-xs text-muted-foreground">
                Beta health check · Verifies APIs, database, and core flows
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/">
              <Button variant="outline" size="sm" data-testid="link-home">
                <ArrowLeft className="h-4 w-4 mr-2" /> Converter
              </Button>
            </Link>
            <Link href="/workspace">
              <Button
                size="sm"
                className="bg-gradient-to-r from-violet-500 to-indigo-600 hover:from-violet-600 hover:to-indigo-700 text-white"
                data-testid="link-workspace"
              >
                Workspace
              </Button>
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <Card className="p-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold mb-1">Run a full system check</h2>
            <p className="text-sm text-muted-foreground">
              Verifies environment secrets, database, all four AI models, storage CRUD, and the
              end-to-end Workspace memory flow. Takes ~10–30 seconds.
            </p>
          </div>
          <Button
            onClick={runDiag}
            disabled={running}
            size="lg"
            className="bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white"
            data-testid="button-run-diagnostic"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Running...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 mr-2" /> Run Diagnostic
              </>
            )}
          </Button>
        </Card>

        {error && (
          <Card className="p-4 border-red-500/40 bg-red-500/5">
            <div className="flex items-center gap-2 text-red-500">
              <XCircle className="h-5 w-5" />
              <span className="font-medium">Diagnostic failed to run:</span>
              <span className="text-sm">{error}</span>
            </div>
          </Card>
        )}

        {summary && overallStatus && (
          <Card
            className={`p-5 border-2 ${
              overallStatus === "pass"
                ? "border-emerald-500/40 bg-emerald-500/5"
                : overallStatus === "warn"
                ? "border-amber-500/40 bg-amber-500/5"
                : "border-red-500/40 bg-red-500/5"
            }`}
            data-testid="card-summary"
          >
            <div className="flex items-center gap-3">
              <StatusIcon status={overallStatus} />
              <div>
                <div className="font-semibold">
                  {overallStatus === "pass"
                    ? "All systems operational"
                    : overallStatus === "warn"
                    ? "Operational with warnings"
                    : "Issues detected"}
                </div>
                <div className="text-sm text-muted-foreground">
                  {summary.passed} passed · {summary.warned} warning(s) · {summary.failed} failed ·
                  {" "}
                  {summary.total} total
                </div>
              </div>
            </div>
          </Card>
        )}

        {groupOrder.length === 0 && !running && (
          <Card className="p-8 text-center text-sm text-muted-foreground">
            Click "Run Diagnostic" above to begin.
          </Card>
        )}

        {groupOrder.map((g) => (
          <Card key={g} className="p-5">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
              {g}
            </h3>
            <div className="space-y-2">
              {groups[g].map((row) => (
                <div
                  key={row.id}
                  className="flex items-start gap-3 p-3 rounded-md border border-border bg-card/40"
                  data-testid={`row-check-${row.id}`}
                >
                  <div className="pt-0.5">
                    <StatusIcon status={row.status} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-sm">{row.label}</div>
                      {row.durationMs !== undefined && (
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {row.durationMs}ms
                        </div>
                      )}
                    </div>
                    {row.detail && (
                      <div
                        className={`text-xs mt-1 ${
                          row.status === "fail"
                            ? "text-red-500"
                            : row.status === "warn"
                            ? "text-amber-500"
                            : "text-muted-foreground"
                        }`}
                      >
                        {row.detail}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </main>
    </div>
  );
}
