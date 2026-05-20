import type { CoherenceProgress } from "@/lib/coherence-client";
import { Loader2, CheckCircle2, AlertTriangle, FileText, Layers, Wrench } from "lucide-react";

function phaseLabel(p: CoherenceProgress["phase"]): string {
  switch (p) {
    case "skeleton": return "Pass 1 / 3 — Extracting global skeleton";
    case "chunks": return "Pass 2 / 3 — Processing chunks with skeleton constraints";
    case "stitch": return "Pass 3 / 3 — Stitching for cross-chunk coherence";
    case "complete": return "Complete";
    case "error": return "Failed";
    default: return "Initializing";
  }
}

export function CoherencePanel({ progress, active, mode }: { progress: CoherenceProgress; active: boolean; mode: "fictionalize" | "defictionalize" }) {
  if (!active && progress.phase === "idle") return null;

  const pct = progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : 0;
  const isDone = progress.phase === "complete";
  const isError = progress.phase === "error";

  return (
    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/20 p-4 space-y-3" data-testid="panel-coherence">
      <div className="flex items-center gap-2">
        {isDone ? (
          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
        ) : isError ? (
          <AlertTriangle className="h-5 w-5 text-red-500" />
        ) : (
          <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
        )}
        <span className="font-medium" data-testid="text-coherence-phase">{phaseLabel(progress.phase)}</span>
        {progress.total > 0 && progress.phase === "chunks" && (
          <span className="text-sm text-muted-foreground ml-auto" data-testid="text-coherence-progress">
            chunk {progress.current} / {progress.total}
          </span>
        )}
      </div>

      {progress.phase === "chunks" && progress.total > 0 && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${pct}%` }}
            data-testid="bar-coherence-progress"
          />
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        {progress.skeleton && (
          <>
            <div className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-muted-foreground" /> <span>{progress.skeleton.outlineCount} outline pts</span></div>
            <div className="flex items-center gap-1.5"><Layers className="h-3.5 w-3.5 text-muted-foreground" /> <span>{progress.skeleton.termCount} key terms</span></div>
            <div className="flex items-center gap-1.5"><Wrench className="h-3.5 w-3.5 text-muted-foreground" /> <span>{progress.skeleton.commitmentCount} commitments</span></div>
            <div className="flex items-center gap-1.5"><span className="text-muted-foreground">·</span> <span>{progress.skeleton.entityCount} entities</span></div>
          </>
        )}
        {progress.runningWords > 0 && (
          <div className="col-span-full text-muted-foreground" data-testid="text-coherence-words">
            {progress.runningWords.toLocaleString()} words generated{progress.finalWordCount ? ` (final ${progress.finalWordCount.toLocaleString()})` : ""}
            {progress.lengthMode && <span className="ml-2 text-emerald-600 dark:text-emerald-400">[{progress.lengthMode.replace(/_/g, " ")}]</span>}
          </div>
        )}
      </div>

      {progress.skeleton?.thesis && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Skeleton thesis</summary>
          <p className="mt-1 pl-3 border-l-2 border-emerald-500/30 italic">{progress.skeleton.thesis}</p>
        </details>
      )}

      {progress.stitch && (progress.stitch.conflicts !== "none" || progress.stitch.repairPlan !== "no repairs needed") && (
        <details className="text-xs" data-testid="details-stitch-report">
          <summary className="cursor-pointer text-amber-600 dark:text-amber-400 hover:text-amber-700">
            Stitch report — coherence findings
          </summary>
          <div className="mt-2 space-y-2">
            <div>
              <div className="font-medium">Conflicts</div>
              <pre className="whitespace-pre-wrap text-xs text-muted-foreground">{progress.stitch.conflicts}</pre>
            </div>
            <div>
              <div className="font-medium">Repair plan</div>
              <pre className="whitespace-pre-wrap text-xs text-muted-foreground">{progress.stitch.repairPlan}</pre>
            </div>
          </div>
        </details>
      )}

      {isError && progress.error && (
        <p className="text-sm text-red-600 dark:text-red-400" data-testid="text-coherence-error">{progress.error}</p>
      )}
    </div>
  );
}
