import { useState, useEffect } from "react";
import { type AIModel, type ChatMessage, DEFAULT_INSTRUCTIONS, DEFAULT_STYLE_SAMPLE } from "@shared/schema";
import { ModelSelector } from "@/components/ModelSelector";
import { TextBox } from "@/components/TextBox";
import { StylePresetSelector } from "@/components/StylePresetSelector";
import { OutputActions } from "@/components/OutputActions";
import { RewriteDialog } from "@/components/RewriteDialog";
import { AIChat } from "@/components/AIChat";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Sparkles, Loader2, X, Trash2, ArrowRight, PlayCircle, BookText, Network } from "lucide-react";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { runCoherence, emptyProgress, type CoherenceProgress } from "@/lib/coherence-client";
import { CoherencePanel } from "@/components/CoherencePanel";

// Remove all markdown formatting from text
function stripMarkdown(text: string): string {
  // Remove markdown headers (# and ##, etc.)
  let cleaned = text.replace(/^#{1,6}\s+/gm, '');
  // Remove bold markers (**)
  cleaned = cleaned.replace(/\*\*/g, '');
  // Remove italic markers (*)
  cleaned = cleaned.replace(/\*/g, '');
  return cleaned;
}

export default function Home() {
  const [selectedModel, setSelectedModel] = useState<AIModel>("zhi2");
  const [inputText, setInputText] = useState("");
  const [instructions, setInstructions] = useState(DEFAULT_INSTRUCTIONS);
  const [styleSample, setStyleSample] = useState(DEFAULT_STYLE_SAMPLE);
  const [output, setOutput] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [longDocMode, setLongDocMode] = useState(false);
  const [coherenceProgress, setCoherenceProgress] = useState<CoherenceProgress>(emptyProgress());
  const { toast } = useToast();

  // Auto-suggest long-doc mode for big inputs
  const inputWordCount = inputText.trim() ? inputText.trim().split(/\s+/).length : 0;
  const longDocRecommended = inputWordCount >= 2000;

  const handleFileUpload = async (file: File, target: "input" | "style") => {
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error("Upload failed");

      const data = await response.json();
      
      if (target === "input") {
        setInputText(data.text);
      } else {
        setStyleSample(data.text);
      }

      toast({
        title: "File uploaded successfully",
        description: `${data.filename} has been loaded`,
      });
    } catch (error) {
      toast({
        title: "Upload failed",
        description: "Please try again",
        variant: "destructive",
      });
    }
  };

  const handleFictionalize = async () => {
    if (!inputText.trim()) {
      toast({
        title: "Input required",
        description: "Please enter some text to convert",
        variant: "destructive",
      });
      return;
    }

    const controller = new AbortController();
    setAbortController(controller);
    setIsProcessing(true);
    setOutput("");

    // Long-document coherent path: 3-pass skeleton → chunks → stitch
    if (longDocMode) {
      setCoherenceProgress(emptyProgress());
      const chunkBuffer: string[] = [];
      try {
        await runCoherence({
          mode: "fictionalize",
          model: selectedModel,
          inputText,
          instructions,
          styleSample,
          signal: controller.signal,
          onProgress: setCoherenceProgress,
          onChunkText: (text, index) => {
            chunkBuffer[index] = text;
            setOutput(chunkBuffer.filter(Boolean).join("\n\n"));
          },
        });
        toast({ title: "Fictionalized!", description: "Long-document coherence pipeline complete." });
      } catch (error: any) {
        if (error?.name !== "AbortError") {
          toast({ title: "Coherence run failed", description: error?.message || "Please try again", variant: "destructive" });
        }
      } finally {
        setIsProcessing(false);
        setAbortController(null);
      }
      return;
    }

    try {
      const response = await fetch("/api/fictionalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inputText,
          instructions,
          styleSample,
          model: selectedModel,
        }),
        signal: controller.signal,
      });

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      
      if (!reader) throw new Error("No reader available");

      let buffer = "";
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || "";
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') {
              setIsProcessing(false);
              toast({
                title: "Fictionalized!",
                description: "Your text has been converted to fiction",
              });
              return;
            }
            
            try {
              const parsed = JSON.parse(data);
              if (parsed.chunk) {
                console.log('[FICTIONALIZE] Chunk:', parsed.chunk);
                const cleanChunk = stripMarkdown(parsed.chunk);
                setOutput(prev => prev + cleanChunk);
                console.log('[FICTIONALIZE] State updated');
                
                // Force a micro-task to allow React to render
                await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
              }
            } catch (e) {
              // Skip invalid JSON
            }
          }
        }
      }
    } catch (error: any) {
      if (error.name === 'AbortError') {
        toast({
          title: "Stopped",
          description: "Generation was stopped",
        });
      } else {
        toast({
          title: "Fictionalization failed",
          description: "Please try again",
          variant: "destructive",
        });
      }
      setIsProcessing(false);
      setAbortController(null);
    }
  };

  const handleStop = () => {
    if (abortController) {
      abortController.abort();
      setAbortController(null);
      setIsProcessing(false);
    }
  };

  const handleNuclearReset = () => {
    setInputText("");
    setInstructions(DEFAULT_INSTRUCTIONS);
    setStyleSample(DEFAULT_STYLE_SAMPLE);
    setOutput("");
    setIsProcessing(false);
    setAbortController(null);
    toast({
      title: "Reset Complete",
      description: "All text boxes have been cleared",
    });
  };

  const handleRewrite = async (rewriteInstructions: string) => {
    setIsProcessing(true);
    setOutput("");
    
    try {
      const response = await fetch("/api/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentOutput: output,
          instructions: rewriteInstructions,
          model: selectedModel,
        }),
      });

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      
      if (!reader) throw new Error("No reader available");

      let buffer = "";
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || "";
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') {
              setIsProcessing(false);
              toast({
                title: "Rewritten!",
                description: "Your output has been rewritten",
              });
              return;
            }
            
            try {
              const parsed = JSON.parse(data);
              if (parsed.chunk) {
                console.log('[REWRITE] Chunk:', parsed.chunk);
                const cleanChunk = stripMarkdown(parsed.chunk);
                setOutput(prev => prev + cleanChunk);
                console.log('[REWRITE] State updated');
                await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
              }
            } catch (e) {
              // Skip invalid JSON
            }
          }
        }
      }
    } catch (error) {
      toast({
        title: "Rewrite failed",
        description: "Please try again",
        variant: "destructive",
      });
      setIsProcessing(false);
    }
  };

  const handleDownload = async (format: "txt" | "pdf" | "docx") => {
    try {
      const response = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: output, format }),
      });

      if (!response.ok) throw new Error("Download failed");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fiction.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast({
        title: "Downloaded!",
        description: `Your file has been saved as fiction.${format}`,
      });
    } catch (error) {
      toast({
        title: "Download failed",
        description: "Please try again",
        variant: "destructive",
      });
    }
  };

  const handleChatMessage = async (message: string, history: ChatMessage[]): Promise<ChatMessage> => {
    const response = await apiRequest("POST", "/api/chat", {
      message,
      history,
      model: selectedModel,
    });

    const data = await response.json();
    return data.message;
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Sparkles className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-2xl font-bold">Zhi Fiction Converter</h1>
                <p className="text-sm text-muted-foreground">Non-fiction → Fiction</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <a 
                href="https://www.youtube.com/watch?v=sRaZtSnkybM" 
                target="_blank" 
                rel="noopener noreferrer"
              >
                <Button 
                  variant="default" 
                  size="sm" 
                  data-testid="button-video-tutorial"
                  className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white"
                >
                  <PlayCircle className="h-4 w-4 mr-2" />
                  Video Tutorial
                </Button>
              </a>
              <Link href="/workspace">
                <Button
                  size="sm"
                  className="bg-gradient-to-r from-violet-500 to-indigo-600 hover:from-violet-600 hover:to-indigo-700 text-white"
                  data-testid="button-workspace"
                >
                  <BookText className="h-4 w-4 mr-2" />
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
              <Link href="/book">
                <Button
                  size="sm"
                  className="bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white"
                  data-testid="button-novel"
                >
                  <BookText className="h-4 w-4 mr-2" />
                  Novel Generator
                </Button>
              </Link>
              <Link href="/fiction-to-nonfiction">
                <Button variant="outline" size="sm" data-testid="button-fiction-to-nonfiction">
                  <ArrowRight className="h-4 w-4 mr-2" />
                  Fiction → Non-fiction
                </Button>
              </Link>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-6 py-8">
        <div className="flex flex-col gap-8">
          {/* Model Selector */}
          <div>
            <h2 className="text-sm font-medium text-muted-foreground mb-3">Select AI Model</h2>
            <ModelSelector selectedModel={selectedModel} onModelChange={setSelectedModel} />
          </div>

          {/* Text Boxes Grid */}
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Box 1: Input */}
            <TextBox
              id="input"
              label="Box 1: Input Text"
              value={inputText}
              onChange={setInputText}
              placeholder="Enter the non-fiction text you want to convert to fiction..."
              supportFileUpload
              onFileUpload={(file) => handleFileUpload(file, "input")}
            />

            {/* Box 2: Instructions */}
            <TextBox
              id="instructions"
              label="Box 2: Custom Instructions"
              value={instructions}
              onChange={setInstructions}
              placeholder="Enter custom instructions for how to convert the text..."
            />

            {/* Box 3: Style Sample */}
            <div className="flex flex-col gap-4">
              <TextBox
                id="style"
                label="Box 3: Style Sample"
                value={styleSample}
                onChange={setStyleSample}
                placeholder="Enter or paste a style sample..."
                supportFileUpload
                onFileUpload={(file) => handleFileUpload(file, "style")}
              />
              <StylePresetSelector
                onSelect={(preset) => setStyleSample(preset.content)}
              />
            </div>

            {/* Box 4: Output */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <TextBox
                    id="output"
                    label="Box 4: Output"
                    value={output}
                    onChange={setOutput}
                    placeholder="Your fictionalized output will appear here..."
                    readOnly
                  />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <RewriteDialog
                  onRewrite={handleRewrite}
                  disabled={!output}
                  isLoading={isProcessing}
                />
                <OutputActions output={output} onDownload={handleDownload} />
              </div>
            </div>
          </div>

          {/* Long-document coherence toggle */}
          <div className={`rounded-lg border p-4 flex flex-wrap items-center gap-3 ${longDocRecommended && !longDocMode ? "border-amber-500/50 bg-amber-500/5" : "border-border"}`}>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={longDocMode}
                onChange={(e) => setLongDocMode(e.target.checked)}
                disabled={isProcessing}
                className="h-4 w-4 accent-emerald-500"
                data-testid="checkbox-long-doc-mode"
              />
              <Network className="h-4 w-4 text-emerald-500" />
              <span className="font-medium">Long-document coherence mode</span>
            </label>
            <span className="text-xs text-muted-foreground">
              3-pass pipeline (skeleton → constrained chunks → stitch). Eliminates terminology drift, contradictions, and Frankenstein structure on long inputs. State persisted to Neon.
            </span>
            {longDocRecommended && !longDocMode && (
              <span className="text-xs font-medium text-amber-600 dark:text-amber-400 ml-auto" data-testid="text-long-doc-recommend">
                Recommended — your input is {inputWordCount.toLocaleString()} words
              </span>
            )}
          </div>

          {longDocMode && (
            <CoherencePanel progress={coherenceProgress} active={isProcessing} mode="fictionalize" />
          )}

          {/* Fictionalize Button */}
          <div className="flex justify-center gap-4 py-6">
            <Button
              size="lg"
              onClick={handleNuclearReset}
              variant="outline"
              data-testid="button-nuclear-reset"
              className="px-8 py-6 text-lg gap-3"
              disabled={isProcessing}
            >
              <Trash2 className="h-5 w-5" />
              Nuclear Reset
            </Button>
            <Button
              size="lg"
              onClick={handleFictionalize}
              disabled={isProcessing || !inputText.trim()}
              data-testid="button-fictionalize"
              className="px-12 py-6 text-lg gap-3 hover-elevate active-elevate-2"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  Fictionalize
                </>
              )}
            </Button>
            {isProcessing && (
              <Button
                size="lg"
                onClick={handleStop}
                variant="destructive"
                data-testid="button-stop"
                className="px-12 py-6 text-lg gap-3"
              >
                <X className="h-5 w-5" />
                Stop
              </Button>
            )}
          </div>

          {/* AI Chat */}
          <div className="pt-8 border-t">
            <AIChat
              model={selectedModel}
              onSendToInput={setInputText}
              outputText={output}
              onSendMessage={handleChatMessage}
            />
          </div>
        </div>
      </main>

      <footer className="border-t mt-8">
        <div className="container mx-auto px-6 py-6 text-center text-sm text-muted-foreground">
          Contact:{" "}
          <a
            href="mailto:zhi@zhicourses.org"
            className="text-primary hover:underline"
            data-testid="link-contact-email"
          >
            zhi@zhicourses.org
          </a>
        </div>
      </footer>
    </div>
  );
}
