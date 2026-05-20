import { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  type AIModel,
  type BookOutline,
  type BookProject,
  DEFAULT_STYLE_SAMPLES,
} from "@shared/schema";
import { ModelSelector } from "@/components/ModelSelector";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BookText,
  Loader2,
  X,
  ArrowLeft,
  Download,
  Copy,
  Trash2,
  PlayCircle,
  Sparkles,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

const TARGET_OPTIONS = [
  { value: 5000, label: "Novella · 5,000 words" },
  { value: 15000, label: "Short novel · 15,000 words" },
  { value: 30000, label: "Novel · 30,000 words" },
  { value: 50000, label: "Standard novel · 50,000 words" },
  { value: 75000, label: "Long novel · 75,000 words" },
  { value: 100000, label: "Epic · 100,000 words" },
];

const DEFAULT_NOVEL_INSTRUCTIONS =
  "Write a literary novel with strong, distinct characters, vivid sensory prose, meaningful thematic depth, and a complete dramatic arc that builds to a true climax and earned resolution. Show, don't tell. Use scene and dialogue.";

interface ProgressState {
  status: string;
  message: string;
  outline: BookOutline | null;
  currentChapter: number;
  currentSection: number;
  chapterTitle: string;
  sectionPlan: string;
  sectionTargetWords: number;
  sectionLiveText: string;
  totalWords: number;
}

const initialProgress: ProgressState = {
  status: "idle",
  message: "",
  outline: null,
  currentChapter: 0,
  currentSection: 0,
  chapterTitle: "",
  sectionPlan: "",
  sectionTargetWords: 0,
  sectionLiveText: "",
  totalWords: 0,
};

export default function BookGenerator() {
  const [premise, setPremise] = useState("");
  const [instructions, setInstructions] = useState(DEFAULT_NOVEL_INSTRUCTIONS);
  const [styleId, setStyleId] = useState<string>("custom-blank");
  const [styleSample, setStyleSample] = useState("");
  const [targetWords, setTargetWords] = useState(15000);
  const [model, setModel] = useState<AIModel>("zhi2");

  const [isRunning, setIsRunning] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressState>(initialProgress);
  const [finalText, setFinalText] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const liveTextRef = useRef<HTMLDivElement | null>(null);
  const projectIdRef = useRef<string | null>(null);
  const sectionLiveTextRef = useRef<string>("");
  const currentChapterTitleRef = useRef<string>("");
  const lastChapterIndexRef = useRef<number>(-1);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Library of past books
  const { data: booksData, refetch: refetchBooks } = useQuery<{ books: BookProject[] }>({
    queryKey: ["/api/books"],
  });

  // Auto-scroll live text
  useEffect(() => {
    if (liveTextRef.current) {
      liveTextRef.current.scrollTop = liveTextRef.current.scrollHeight;
    }
  }, [progress.sectionLiveText]);

  // When a style preset is chosen, fill the style sample
  useEffect(() => {
    if (styleId === "custom-blank") return;
    const preset = DEFAULT_STYLE_SAMPLES.find((s) => s.id === styleId);
    if (preset) setStyleSample(preset.content);
  }, [styleId]);

  const handleStart = async () => {
    if (premise.trim().length < 20) {
      toast({
        title: "Premise too short",
        description: "Provide a richer premise or source material (20+ characters).",
        variant: "destructive",
      });
      return;
    }

    setIsRunning(true);
    setFinalText("");
    setProgress({ ...initialProgress, status: "outlining", message: "Generating novel outline..." });
    projectIdRef.current = null;
    sectionLiveTextRef.current = "";
    lastChapterIndexRef.current = -1;

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await fetch("/api/book/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ premise, instructions, styleSample, model, targetWords }),
        signal: ctrl.signal,
      });

      if (!res.ok || !res.body) throw new Error(`Server returned ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const payload = line.slice(6).trim();
          if (payload === "[DONE]") continue;
          try {
            const ev = JSON.parse(payload);
            handleEvent(ev);
          } catch {
            /* ignore */
          }
        }
      }
    } catch (err: any) {
      if (err.name !== "AbortError") {
        toast({ title: "Generation failed", description: err.message, variant: "destructive" });
      }
    } finally {
      setIsRunning(false);
      abortRef.current = null;
      refetchBooks();
      // Pull canonical final text from server (uses ref, never stale)
      const pid = projectIdRef.current;
      if (pid) {
        try {
          const r = await fetch(`/api/book/${pid}`);
          const d = await r.json();
          if (d?.project?.fullText) setFinalText(d.project.fullText);
        } catch {}
      }
    }
  };

  const handleEvent = (ev: any) => {
    switch (ev.type) {
      case "status":
        setProgress((p) => ({ ...p, status: ev.status, message: ev.message }));
        break;
      case "project":
        projectIdRef.current = ev.projectId;
        setProjectId(ev.projectId);
        break;
      case "outline_done":
        setProgress((p) => ({ ...p, outline: ev.outline, status: "writing", message: "Writing novel..." }));
        break;
      case "section_start": {
        sectionLiveTextRef.current = "";
        currentChapterTitleRef.current = ev.chapterTitle;
        // If this is a new chapter (and not the very first section), insert a chapter heading
        let headingPrefix = "";
        if (ev.chapterIndex !== lastChapterIndexRef.current) {
          const chNum = ev.chapterIndex + 1;
          headingPrefix = `\n\nChapter ${chNum}${ev.chapterTitle ? `: ${ev.chapterTitle}` : ""}\n\n`;
          lastChapterIndexRef.current = ev.chapterIndex;
          setFinalText((ft) => ft + headingPrefix);
        }
        setProgress((p) => ({
          ...p,
          status: "writing",
          currentChapter: ev.chapterIndex,
          currentSection: ev.sectionIndex,
          chapterTitle: ev.chapterTitle,
          sectionPlan: ev.plan,
          sectionTargetWords: ev.targetWords,
          sectionLiveText: "",
        }));
        break;
      }
      case "chunk":
        sectionLiveTextRef.current += ev.text;
        setProgress((p) => ({ ...p, sectionLiveText: p.sectionLiveText + ev.text }));
        break;
      case "section_done":
        // Append the just-completed section to the canonical assembled output
        setFinalText((ft) => ft + sectionLiveTextRef.current.trim() + "\n\n");
        sectionLiveTextRef.current = "";
        setProgress((p) => ({ ...p, totalWords: ev.totalWords, sectionLiveText: "" }));
        break;
      case "complete":
        setProgress((p) => ({ ...p, status: "complete", message: "Novel complete!" }));
        toast({ title: "Novel complete", description: `${ev.totalWords.toLocaleString()} words written.` });
        break;
      case "error":
        toast({ title: "Generation error", description: ev.message, variant: "destructive" });
        break;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    if (projectId) {
      fetch(`/api/book/${projectId}/cancel`, { method: "POST" }).catch(() => {});
    }
    toast({ title: "Generation stopped" });
  };

  const handleLoadProject = async (id: string) => {
    try {
      const r = await fetch(`/api/book/${id}`);
      const d = await r.json();
      if (d?.project) {
        setFinalText(d.project.fullText || "");
        setProjectId(id);
        setProgress({
          ...initialProgress,
          status: d.project.status,
          message: `Loaded: ${d.project.title}`,
          outline: d.project.outline,
          totalWords: d.project.totalWords,
        });
      }
    } catch {
      toast({ title: "Failed to load", variant: "destructive" });
    }
  };

  const handleDeleteProject = async (id: string) => {
    if (!confirm("Delete this novel permanently?")) return;
    await fetch(`/api/book/${id}`, { method: "DELETE" });
    refetchBooks();
    if (id === projectId) {
      setProjectId(null);
      setFinalText("");
      setProgress(initialProgress);
    }
  };

  const handleDownload = async (format: "txt" | "pdf" | "docx") => {
    const text = finalText || progress.sectionLiveText;
    if (!text) return;
    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, format }),
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(progress.outline?.title || "novel").replace(/\s+/g, "_")}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast({ title: "Download failed", variant: "destructive" });
    }
  };

  const handleCopy = async () => {
    const text = finalText || progress.sectionLiveText;
    if (!text) return;
    await navigator.clipboard.writeText(text);
    toast({ title: "Copied to clipboard" });
  };

  const overallProgress =
    progress.outline && targetWords > 0
      ? Math.min(100, Math.round((progress.totalWords / targetWords) * 100))
      : 0;

  const totalSections = progress.outline?.chapters.reduce(
    (sum, c) => sum + (c.sections?.length || 0),
    0,
  );
  const sectionsDone = progress.outline
    ? progress.outline.chapters.slice(0, progress.currentChapter).reduce(
        (s, c) => s + (c.sections?.length || 0),
        0,
      ) + progress.currentSection
    : 0;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BookText className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-xl font-bold" data-testid="text-title">Zhi Novel Generator</h1>
              <p className="text-xs text-muted-foreground">Coherent long-form generation · NeuroText engine</p>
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
                data-testid="button-workspace"
              >
                Workspace
              </Button>
            </Link>
            <Link href="/diagnostic">
              <Button
                size="sm"
                className="bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white"
                data-testid="button-diagnostic"
              >
                Diagnostic
              </Button>
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Inputs */}
        <Card className="p-5 space-y-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Sparkles className="h-5 w-5" /> Novel Setup
          </h2>

          <div>
            <Label htmlFor="premise">Premise / Source Material</Label>
            <Textarea
              id="premise"
              value={premise}
              onChange={(e) => setPremise(e.target.value)}
              placeholder="Describe the novel you want. A premise, source non-fiction text, character ideas, themes — anything. The richer the input, the better the result."
              className="min-h-[180px] mt-1"
              disabled={isRunning}
              data-testid="input-premise"
            />
            <p className="text-xs text-muted-foreground mt-1">{premise.length} characters</p>
          </div>

          <div>
            <Label htmlFor="instructions">Author Instructions</Label>
            <Textarea
              id="instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="min-h-[100px] mt-1"
              disabled={isRunning}
              data-testid="input-instructions"
            />
          </div>

          <div>
            <Label>Style Reference</Label>
            <Select value={styleId} onValueChange={setStyleId} disabled={isRunning}>
              <SelectTrigger className="mt-1" data-testid="select-style">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="custom-blank">No preset (use custom below)</SelectItem>
                {DEFAULT_STYLE_SAMPLES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name} — {s.author}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Textarea
              value={styleSample}
              onChange={(e) => setStyleSample(e.target.value)}
              placeholder="Optional style sample passage..."
              className="min-h-[80px] mt-2"
              disabled={isRunning}
              data-testid="input-style-sample"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Target Length</Label>
              <Select
                value={String(targetWords)}
                onValueChange={(v) => setTargetWords(Number(v))}
                disabled={isRunning}
              >
                <SelectTrigger className="mt-1" data-testid="select-target-words">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TARGET_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>AI Model</Label>
              <div className="mt-1">
                <ModelSelector selectedModel={model} onModelChange={setModel} />
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            {!isRunning ? (
              <Button onClick={handleStart} className="flex-1" data-testid="button-generate">
                <BookText className="h-4 w-4 mr-2" /> Generate Novel
              </Button>
            ) : (
              <Button onClick={handleStop} variant="destructive" className="flex-1" data-testid="button-stop">
                <X className="h-4 w-4 mr-2" /> Stop Generation
              </Button>
            )}
          </div>

          {/* Library */}
          {booksData?.books && booksData.books.length > 0 && (
            <div className="pt-4 border-t border-border">
              <h3 className="text-sm font-semibold mb-2">Your Library</h3>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {booksData.books.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between text-sm p-2 rounded hover-elevate"
                    data-testid={`book-${b.id}`}
                  >
                    <button
                      className="flex-1 text-left truncate"
                      onClick={() => handleLoadProject(b.id)}
                    >
                      <div className="font-medium truncate">{b.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {b.totalWords.toLocaleString()} words · {b.status}
                      </div>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => handleDeleteProject(b.id)}
                      data-testid={`button-delete-${b.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Right: Progress + Output */}
        <Card className="p-5 space-y-4 flex flex-col">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">
              {progress.outline?.title || "Output"}
            </h2>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopy}
                disabled={!finalText && !progress.sectionLiveText}
                data-testid="button-copy"
              >
                <Copy className="h-3.5 w-3.5 mr-1" /> Copy
              </Button>
              <Select onValueChange={(v: any) => handleDownload(v)}>
                <SelectTrigger className="w-[110px] h-8" data-testid="select-download">
                  <SelectValue placeholder="Download" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="txt">TXT</SelectItem>
                  <SelectItem value="pdf">PDF</SelectItem>
                  <SelectItem value="docx">DOCX</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Progress bar */}
          {(isRunning || progress.outline) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {progress.totalWords.toLocaleString()} / {targetWords.toLocaleString()} words
                </span>
                <span className="text-muted-foreground">{overallProgress}%</span>
              </div>
              <Progress value={overallProgress} data-testid="progress-overall" />
              {progress.outline && (
                <div className="text-xs text-muted-foreground">
                  Section {sectionsDone + (isRunning ? 1 : 0)} of {totalSections} ·
                  Chapter {progress.currentChapter + 1}: {progress.chapterTitle}
                </div>
              )}
            </div>
          )}

          {/* Status message */}
          {isRunning && (
            <div className="flex items-center gap-2 text-sm text-primary">
              <Loader2 className="h-4 w-4 animate-spin" />
              {progress.message || "Working..."}
            </div>
          )}

          {/* Current section plan */}
          {isRunning && progress.sectionPlan && (
            <div className="text-xs bg-muted/50 p-2 rounded border border-border">
              <span className="font-semibold">Now writing:</span> {progress.sectionPlan}
            </div>
          )}

          {/* Live streaming section */}
          {isRunning && progress.sectionLiveText && (
            <div
              ref={liveTextRef}
              className="border border-primary/30 bg-primary/5 rounded p-3 max-h-[200px] overflow-y-auto text-sm whitespace-pre-wrap font-serif"
              data-testid="text-live-section"
            >
              {progress.sectionLiveText}
            </div>
          )}

          {/* Final assembled text */}
          <div
            className="flex-1 border border-border rounded p-4 min-h-[400px] max-h-[600px] overflow-y-auto whitespace-pre-wrap font-serif text-sm leading-relaxed"
            data-testid="text-final-output"
          >
            {finalText || (
              <span className="text-muted-foreground italic">
                Your novel will appear here as it's written. Each section is generated with full knowledge of all prior characters, plot events, and world-facts (the rolling Story Bible).
              </span>
            )}
          </div>
        </Card>
      </main>
    </div>
  );
}
