import type { AIModel } from "@shared/schema";

export interface CoherenceProgress {
  phase: "idle" | "skeleton" | "chunks" | "stitch" | "complete" | "error";
  current: number;
  total: number;
  runningWords: number;
  skeleton?: { thesis: string; outlineCount: number; termCount: number; commitmentCount: number; entityCount: number };
  stitch?: { conflicts: string; repairPlan: string };
  log: string[];
  error?: string;
  jobId?: string;
  finalWordCount?: number;
  lengthMode?: string;
}

export function emptyProgress(): CoherenceProgress {
  return { phase: "idle", current: 0, total: 0, runningWords: 0, log: [] };
}

export async function runCoherence(opts: {
  mode: "fictionalize" | "defictionalize";
  model: AIModel;
  inputText: string;
  instructions: string;
  styleSample: string;
  signal: AbortSignal;
  onProgress: (p: CoherenceProgress) => void;
  onChunkText: (text: string, index: number) => void;
}): Promise<void> {
  const progress: CoherenceProgress = emptyProgress();
  const emit = () => opts.onProgress({ ...progress, log: [...progress.log] });

  const response = await fetch("/api/coherence/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: opts.mode,
      model: opts.model,
      inputText: opts.inputText,
      instructions: opts.instructions,
      styleSample: opts.styleSample,
    }),
    signal: opts.signal,
  });

  if (!response.ok) {
    const txt = await response.text().catch(() => "");
    throw new Error(txt || `Server error ${response.status}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("No reader");
  const decoder = new TextDecoder();
  let buffer = "";
  let sawDone = false;
  let sawComplete = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6);
      if (data === "[DONE]") { sawDone = true; return; }
      let evt: any;
      try {
        evt = JSON.parse(data);
      } catch {
        continue;
      }

      switch (evt.type) {
        case "log":
          progress.log.push(evt.message);
          if (evt.jobId) progress.jobId = evt.jobId;
          emit();
          break;
        case "phase":
          progress.phase = evt.phase;
          if (typeof evt.numChunks === "number") progress.total = evt.numChunks;
          emit();
          break;
        case "skeleton":
          progress.skeleton = {
            thesis: evt.thesis,
            outlineCount: evt.outlineCount,
            termCount: evt.termCount,
            commitmentCount: evt.commitmentCount,
            entityCount: evt.entityCount,
          };
          emit();
          break;
        case "chunk_done":
          progress.runningWords = evt.runningWords;
          opts.onChunkText(evt.text, evt.index);
          emit();
          break;
        case "progress":
          progress.current = evt.current;
          progress.total = evt.total;
          progress.runningWords = evt.words;
          emit();
          break;
        case "stitch":
          progress.stitch = { conflicts: evt.conflicts, repairPlan: evt.repairPlan };
          emit();
          break;
        case "complete":
          progress.phase = "complete";
          progress.finalWordCount = evt.finalWordCount;
          progress.lengthMode = evt.lengthMode;
          sawComplete = true;
          emit();
          break;
        case "error":
          progress.phase = "error";
          progress.error = evt.message;
          emit();
          throw new Error(evt.message);
      }
    }
  }

  // Stream ended without a terminal [DONE] or complete event → treat as truncated, not success
  if (!sawDone && !sawComplete) {
    progress.phase = "error";
    progress.error = "Stream ended unexpectedly (no completion signal received)";
    emit();
    throw new Error(progress.error);
  }
}
