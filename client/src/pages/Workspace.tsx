import { useState, useRef, useEffect } from "react";
import { Link } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Send,
  Loader2,
  Brain,
  Sparkles,
  MessageSquare,
  FolderOpen,
  Pencil,
} from "lucide-react";
import type { AIModel } from "@shared/schema";

interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  nodeCount: number;
  compressionCount: number;
  lastTreeUpdate: string | null;
  createdAt: string | null;
}

interface SessionSummary {
  id: string;
  title: string;
  messageCount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

interface TranscriptEntry {
  role: "user" | "assistant";
  content: string;
  ts: number;
}

interface SessionDetail {
  id: string;
  projectId: string;
  title: string;
  transcript: TranscriptEntry[];
}

interface MemoryTier {
  tier: number;
  label: string;
  nodes: number;
  tree: Record<string, string>;
}

const TAG_COLORS: Record<string, string> = {
  ASSERTS: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  REJECTS: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  ASSUMES: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  OPEN: "bg-purple-100 text-purple-900 dark:bg-purple-950 dark:text-purple-200",
  RESOLVED: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  DOCUMENT: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  QUESTION: "bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-200",
  DECISION: "bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200",
};

function getTagAndBody(value: string): { tag: string; body: string } {
  const m = value.match(/^([A-Z]+):\s*(.*)$/s);
  if (m) return { tag: m[1], body: m[2] };
  return { tag: "", body: value };
}

function compareKeys(a: string, b: string): number {
  const ap = a.split(".").map(Number);
  const bp = b.split(".").map(Number);
  for (let i = 0; i < Math.max(ap.length, bp.length); i++) {
    const av = ap[i] || 0;
    const bv = bp[i] || 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

export default function Workspace() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [model, setModel] = useState<AIModel>("zhi2");
  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");
  const [showMemory, setShowMemory] = useState(false);
  const [treeUpdateStatus, setTreeUpdateStatus] = useState<string | null>(null);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const transcriptRef = useRef<HTMLDivElement | null>(null);
  // Mirrors selectedSessionId so in-flight SSE handlers can detect a switch
  // and stop updating UI state for the now-stale session.
  const selectedSessionRef = useRef<string | null>(null);
  useEffect(() => {
    selectedSessionRef.current = selectedSessionId;
  }, [selectedSessionId]);

  // ----- Queries -----
  const { data: projectsData } = useQuery<{ projects: ProjectSummary[] }>({
    queryKey: ["/api/projects"],
  });

  const { data: sessionsData } = useQuery<{ sessions: SessionSummary[] }>({
    queryKey: ["/api/projects", selectedProjectId, "sessions"],
    queryFn: async () => {
      const r = await fetch(`/api/projects/${selectedProjectId}/sessions`);
      return r.json();
    },
    enabled: !!selectedProjectId,
  });

  const { data: sessionData } = useQuery<{ session: SessionDetail }>({
    queryKey: ["/api/sessions", selectedSessionId],
    queryFn: async () => {
      const r = await fetch(`/api/sessions/${selectedSessionId}`);
      return r.json();
    },
    enabled: !!selectedSessionId,
  });

  const { data: memoryData, refetch: refetchMemory } = useQuery<{
    tiers: MemoryTier[];
    archives: { id: string; tier: number; nodeCount: number; createdAt: string }[];
  }>({
    queryKey: ["/api/projects", selectedProjectId, "memory-hierarchy"],
    queryFn: async () => {
      const r = await fetch(`/api/projects/${selectedProjectId}/memory-hierarchy`);
      return r.json();
    },
    enabled: !!selectedProjectId && showMemory,
  });

  // ----- Mutations -----
  const createProject = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const r = await apiRequest("POST", "/api/projects", data);
      return r.json();
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["/api/projects"] });
      setShowCreateProject(false);
      setNewProjectName("");
      setNewProjectDesc("");
      if (data?.project?.id) setSelectedProjectId(data.project.id);
    },
    onError: (e: any) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  const deleteProject = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("DELETE", `/api/projects/${id}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/projects"] });
      setSelectedProjectId(null);
      setSelectedSessionId(null);
    },
  });

  const createSession = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", `/api/projects/${selectedProjectId}/sessions`, {
        title: "New chat",
      });
      return r.json();
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["/api/projects", selectedProjectId, "sessions"] });
      if (data?.session?.id) setSelectedSessionId(data.session.id);
    },
  });

  const deleteSession = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("DELETE", `/api/sessions/${id}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/projects", selectedProjectId, "sessions"] });
      setSelectedSessionId(null);
    },
  });

  const renameSession = useMutation({
    mutationFn: async ({ id, title }: { id: string; title: string }) => {
      await apiRequest("PATCH", `/api/sessions/${id}`, { title });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/projects", selectedProjectId, "sessions"] });
      qc.invalidateQueries({ queryKey: ["/api/sessions", selectedSessionId] });
      setRenamingSessionId(null);
    },
  });

  // Auto-select first project on initial load
  useEffect(() => {
    if (!selectedProjectId && projectsData?.projects?.length) {
      setSelectedProjectId(projectsData.projects[0].id);
    }
  }, [projectsData, selectedProjectId]);

  // Auto-select most recent session when project changes
  useEffect(() => {
    if (sessionsData?.sessions?.length && !selectedSessionId) {
      setSelectedSessionId(sessionsData.sessions[0].id);
    }
  }, [sessionsData, selectedSessionId]);

  // Reset session selection when project changes
  useEffect(() => {
    setSelectedSessionId(null);
    setStreamingText("");
  }, [selectedProjectId]);

  // Auto-scroll transcript
  useEffect(() => {
    if (transcriptRef.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    }
  }, [sessionData?.session?.transcript, streamingText]);

  // ----- Send message -----
  const handleSend = async () => {
    if (!input.trim() || isStreaming) return;
    if (!selectedSessionId) {
      toast({ title: "Select or create a chat first", variant: "destructive" });
      return;
    }

    const message = input;
    const mySessionId = selectedSessionId;
    const myProjectId = selectedProjectId;
    setInput("");
    setStreamingText("");
    setIsStreaming(true);

    try {
      const res = await fetch(`/api/sessions/${mySessionId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, model }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Request failed: ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let liveText = "";
      let serverError: string | null = null;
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
          if (ev.type === "error") {
            serverError = ev.message || "Stream error";
            continue;
          }
          if (ev.type === "chunk" && ev.text) {
            liveText += ev.text;
            // Drop UI updates if user switched away — server still persists.
            if (selectedSessionRef.current === mySessionId) {
              setStreamingText(liveText);
            }
          }
        }
      }
      if (serverError) throw new Error(serverError);

      // Refresh transcript from server (canonical)
      await qc.invalidateQueries({ queryKey: ["/api/sessions", mySessionId] });
      await qc.invalidateQueries({ queryKey: ["/api/projects", myProjectId, "sessions"] });
      if (selectedSessionRef.current === mySessionId) setStreamingText("");

      // Trigger background tractatus update
      triggerTractatusUpdate(mySessionId, myProjectId!);
    } catch (e: any) {
      toast({ title: "Chat failed", description: e.message, variant: "destructive" });
      if (selectedSessionRef.current === mySessionId) setStreamingText("");
    } finally {
      if (selectedSessionRef.current === mySessionId) setIsStreaming(false);
      else setIsStreaming(false);
    }
  };

  // Background tractatus update — fire-and-forget, surface result via toast.
  // Only updates UI status when user is still viewing the originating project.
  const triggerTractatusUpdate = async (sessionId: string, projectId: string) => {
    const setStatusIfActive = (s: string | null) => {
      if (selectedProjectId === projectId || s === null) setTreeUpdateStatus(s);
    };
    setStatusIfActive("Updating project memory...");
    try {
      const res = await fetch(`/api/sessions/${sessionId}/tractatus-update`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model }),
      });
      if (!res.ok || !res.body) {
        setStatusIfActive(null);
        return;
      }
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
          if (ev.type === "merged") {
            setStatusIfActive(`Memory updated: +${ev.added} nodes (total ${ev.nodeCount})`);
            qc.invalidateQueries({ queryKey: ["/api/projects"] });
            qc.invalidateQueries({
              queryKey: ["/api/projects", projectId, "memory-hierarchy"],
            });
          } else if (ev.type === "no_changes") {
            setStatusIfActive("No new memory nodes from this exchange.");
          } else if (ev.type === "skipped") {
            setStatusIfActive("Memory update skipped (parse failure).");
          } else if (ev.type === "compression_done") {
            toast({
              title: "Memory compressed",
              description: `Tier ${ev.tier}: ${ev.originalNodes} → ${ev.summaryNodes} nodes`,
            });
          } else if (ev.type === "error" || ev.type === "compression_error") {
            console.warn("Tractatus update issue:", ev.message);
          }
        }
      }
    } catch (e) {
      console.warn("Tractatus update failed:", e);
      setStatusIfActive(null);
    }
    setTimeout(() => setStatusIfActive(null), 6000);
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const selectedProject = projectsData?.projects?.find((p) => p.id === selectedProjectId);
  const transcript = sessionData?.session?.transcript || [];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b px-6 py-3 flex items-center justify-between bg-card/50">
        <div className="flex items-center gap-3">
          <Brain className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-bold" data-testid="title-workspace">Zhi Workspace</h1>
            <p className="text-xs text-muted-foreground">
              Persistent project memory · Tractatus tree engine
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/">
            <Button variant="outline" size="sm" data-testid="link-converter">
              <ArrowLeft className="h-4 w-4 mr-1" /> Converter
            </Button>
          </Link>
          <Link href="/book">
            <Button variant="outline" size="sm" data-testid="link-novel">
              Novel Generator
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
      </header>

      {/* Body: 3-column layout */}
      <div className="flex-1 grid grid-cols-[260px_280px_1fr] min-h-0">
        {/* Column 1: Projects */}
        <aside className="border-r bg-card/30 flex flex-col">
          <div className="p-3 border-b flex items-center justify-between">
            <span className="font-semibold text-sm flex items-center gap-2">
              <FolderOpen className="h-4 w-4" /> Projects
            </span>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => setShowCreateProject(true)}
              data-testid="button-new-project"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <ScrollArea className="flex-1">
            <div className="p-2 flex flex-col gap-1">
              {(projectsData?.projects || []).length === 0 && (
                <div className="text-xs text-muted-foreground p-3">
                  No projects yet. Click + to create your first project.
                </div>
              )}
              {(projectsData?.projects || []).map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedProjectId(p.id)}
                  data-testid={`project-${p.id}`}
                  className={`text-left rounded-md px-3 py-2 text-sm hover-elevate active-elevate-2 ${
                    selectedProjectId === p.id ? "bg-primary/10 border border-primary/30" : ""
                  }`}
                >
                  <div className="font-medium truncate">{p.name}</div>
                  <div className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                    <span>{p.nodeCount} memory nodes</span>
                    {p.compressionCount > 0 && (
                      <Badge variant="secondary" className="text-[10px] px-1 py-0">
                        {p.compressionCount}x compressed
                      </Badge>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </ScrollArea>
          {selectedProject && (
            <div className="border-t p-3 flex flex-col gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowMemory(true);
                  refetchMemory();
                }}
                data-testid="button-view-memory"
              >
                <Brain className="h-4 w-4 mr-1" /> View memory
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (confirm(`Delete project "${selectedProject.name}" and all its chats? This cannot be undone.`)) {
                    deleteProject.mutate(selectedProject.id);
                  }
                }}
                data-testid="button-delete-project"
              >
                <Trash2 className="h-4 w-4 mr-1" /> Delete project
              </Button>
            </div>
          )}
        </aside>

        {/* Column 2: Sessions */}
        <aside className="border-r bg-card/20 flex flex-col">
          <div className="p-3 border-b flex items-center justify-between">
            <span className="font-semibold text-sm flex items-center gap-2">
              <MessageSquare className="h-4 w-4" /> Chats
            </span>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              disabled={!selectedProjectId}
              onClick={() => createSession.mutate()}
              data-testid="button-new-session"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <ScrollArea className="flex-1">
            <div className="p-2 flex flex-col gap-1">
              {!selectedProjectId && (
                <div className="text-xs text-muted-foreground p-3">
                  Select a project to see its chats.
                </div>
              )}
              {selectedProjectId && (sessionsData?.sessions || []).length === 0 && (
                <div className="text-xs text-muted-foreground p-3">
                  No chats yet. Click + to start one.
                </div>
              )}
              {(sessionsData?.sessions || []).map((s) => (
                <div
                  key={s.id}
                  className={`group rounded-md px-3 py-2 text-sm hover-elevate active-elevate-2 cursor-pointer ${
                    selectedSessionId === s.id ? "bg-primary/10 border border-primary/30" : ""
                  }`}
                  onClick={() => setSelectedSessionId(s.id)}
                  data-testid={`session-${s.id}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    {renamingSessionId === s.id ? (
                      <Input
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter")
                            renameSession.mutate({ id: s.id, title: renameValue || s.title });
                          if (e.key === "Escape") setRenamingSessionId(null);
                        }}
                        onBlur={() =>
                          renameSession.mutate({ id: s.id, title: renameValue || s.title })
                        }
                        autoFocus
                        className="h-6 text-sm"
                      />
                    ) : (
                      <>
                        <span className="font-medium truncate flex-1">{s.title}</span>
                        <div className="opacity-0 group-hover:opacity-100 flex gap-1">
                          <button
                            className="p-1 rounded hover:bg-accent"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenameValue(s.title);
                              setRenamingSessionId(s.id);
                            }}
                            data-testid={`rename-session-${s.id}`}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            className="p-1 rounded hover:bg-destructive/20"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`Delete chat "${s.title}"?`))
                                deleteSession.mutate(s.id);
                            }}
                            data-testid={`delete-session-${s.id}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {s.messageCount} messages
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </aside>

        {/* Column 3: Chat pane */}
        <main className="flex flex-col min-h-0 bg-background">
          {!selectedProjectId ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center max-w-md">
                <Brain className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <h2 className="text-xl font-semibold mb-2">Welcome to Zhi Workspace</h2>
                <p className="text-sm">
                  Create a project to begin. Each project remembers everything across chats via the
                  Tractatus tree — a numbered, tagged outline of decisions, facts, open questions,
                  and rejections that grows automatically as you work.
                </p>
              </div>
            </div>
          ) : !selectedSessionId ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p className="mb-4">No chat selected.</p>
                <Button onClick={() => createSession.mutate()} data-testid="button-start-chat">
                  <Plus className="h-4 w-4 mr-2" /> Start a new chat
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="border-b px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{sessionData?.session?.title}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {selectedProject?.name} · {selectedProject?.nodeCount} memory nodes
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Select value={model} onValueChange={(v) => setModel(v as AIModel)}>
                    <SelectTrigger className="w-[140px] h-8" data-testid="select-model">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="zhi1">Zhi 1 (GPT-5)</SelectItem>
                      <SelectItem value="zhi2">Zhi 2 (Claude) ★</SelectItem>
                      <SelectItem value="zhi3">Zhi 3 (DeepSeek)</SelectItem>
                      <SelectItem value="zhi4">Zhi 4 (Perplexity)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {treeUpdateStatus && (
                <div className="bg-amber-100 dark:bg-amber-950 border-b border-amber-300 dark:border-amber-800 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <Sparkles className="h-3 w-3" />
                  {treeUpdateStatus}
                </div>
              )}

              {/* Transcript */}
              <ScrollArea className="flex-1">
                <div ref={transcriptRef} className="p-4 max-w-4xl mx-auto flex flex-col gap-4">
                  {transcript.length === 0 && !streamingText && (
                    <div className="text-center text-muted-foreground py-12">
                      <p className="text-sm">
                        Start the conversation. The AI has access to all of this project's memory.
                      </p>
                    </div>
                  )}
                  {transcript.map((m, i) => (
                    <div
                      key={i}
                      className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                      data-testid={`msg-${m.role}-${i}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-4 py-3 ${
                          m.role === "user"
                            ? "bg-primary text-primary-foreground"
                            : "bg-card border"
                        }`}
                      >
                        <p className="text-base leading-relaxed whitespace-pre-wrap">{m.content}</p>
                      </div>
                    </div>
                  ))}
                  {streamingText && (
                    <div className="flex justify-start">
                      <div className="max-w-[85%] rounded-xl px-4 py-3 bg-card border">
                        <p className="text-base leading-relaxed whitespace-pre-wrap">
                          {streamingText}
                          <span className="inline-block w-1.5 h-4 bg-primary/60 animate-pulse ml-0.5" />
                        </p>
                      </div>
                    </div>
                  )}
                  {isStreaming && !streamingText && (
                    <div className="flex justify-start">
                      <div className="bg-card border rounded-xl px-4 py-3 flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span className="text-sm text-muted-foreground">
                          Loading project memory...
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>

              {/* Composer */}
              <div className="border-t p-3 bg-card/30">
                <div className="max-w-4xl mx-auto flex gap-2">
                  <Textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKey}
                    placeholder="Ask anything about your project. The AI remembers everything via the Tractatus tree."
                    className="min-h-[64px] resize-none"
                    disabled={isStreaming}
                    data-testid="input-message"
                  />
                  <Button
                    onClick={handleSend}
                    disabled={!input.trim() || isStreaming}
                    className="h-auto px-5"
                    data-testid="button-send"
                  >
                    {isStreaming ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Send className="h-5 w-5" />
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {/* Create project dialog */}
      <Dialog open={showCreateProject} onOpenChange={setShowCreateProject}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New Project</DialogTitle>
            <DialogDescription>
              A project bundles related chats and remembers everything across sessions via its
              Tractatus tree.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div>
              <label className="text-sm font-medium mb-1 block">Project name</label>
              <Input
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="e.g. Novel — The Lighthouse Keeper"
                data-testid="input-project-name"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">
                Description <span className="text-muted-foreground">(optional)</span>
              </label>
              <Textarea
                value={newProjectDesc}
                onChange={(e) => setNewProjectDesc(e.target.value)}
                placeholder="What is this project about? Helps seed the AI's context."
                rows={3}
                data-testid="input-project-desc"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateProject(false)}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                createProject.mutate({ name: newProjectName, description: newProjectDesc })
              }
              disabled={!newProjectName.trim() || createProject.isPending}
              data-testid="button-create-project"
            >
              {createProject.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Plus className="h-4 w-4 mr-2" />
              )}
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Memory hierarchy dialog */}
      <Dialog open={showMemory} onOpenChange={setShowMemory}>
        <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" /> Project Memory — {selectedProject?.name}
            </DialogTitle>
            <DialogDescription>
              The Tractatus tree — every numbered node is a piece of long-term project memory the AI
              uses on every reply.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="flex-1 min-h-0">
            <div className="space-y-6 pr-2">
              {(memoryData?.tiers || []).map((t) => {
                const keys = Object.keys(t.tree).sort(compareKeys);
                return (
                  <div key={t.tier}>
                    <h3 className="font-semibold text-sm mb-2 sticky top-0 bg-background py-1">
                      Tier {t.tier} — {t.label} ({t.nodes} nodes)
                    </h3>
                    {keys.length === 0 ? (
                      <div className="text-xs text-muted-foreground italic">empty</div>
                    ) : (
                      <div className="space-y-1.5">
                        {keys.map((k) => {
                          const { tag, body } = getTagAndBody(t.tree[k]);
                          return (
                            <div key={k} className="flex gap-2 text-sm">
                              <span className="font-mono text-xs text-muted-foreground w-14 shrink-0 pt-0.5">
                                {k}
                              </span>
                              {tag && (
                                <Badge
                                  className={`shrink-0 ${TAG_COLORS[tag] || ""}`}
                                  variant="secondary"
                                >
                                  {tag}
                                </Badge>
                              )}
                              <span className="flex-1">{body}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {(memoryData?.archives || []).length > 0 && (
                <div>
                  <h3 className="font-semibold text-sm mb-2">Compression Archives</h3>
                  <div className="text-xs text-muted-foreground space-y-1">
                    {(memoryData?.archives || []).map((a) => (
                      <div key={a.id}>
                        Tier {a.tier} snapshot · {a.nodeCount} nodes ·{" "}
                        {a.createdAt ? new Date(a.createdAt).toLocaleString() : ""}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {(memoryData?.tiers || []).length === 0 && (
                <div className="text-sm text-muted-foreground">
                  No memory yet. Have a conversation in any chat — new memory nodes will appear here
                  automatically after each exchange.
                </div>
              )}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}
