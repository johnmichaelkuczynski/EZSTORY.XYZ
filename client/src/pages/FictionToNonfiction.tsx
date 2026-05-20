import { useState } from "react";
import { type AIModel, type ChatMessage } from "@shared/schema";
import { NONFICTION_STYLE_PRESETS, DEFAULT_NONFICTION_INSTRUCTIONS } from "@shared/nonfiction-presets";
import { ModelSelector } from "@/components/ModelSelector";
import { TextBox } from "@/components/TextBox";
import { OutputActions } from "@/components/OutputActions";
import { RewriteDialog } from "@/components/RewriteDialog";
import { AIChat } from "@/components/AIChat";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BookOpen, Loader2, X, Trash2, ArrowLeft, PlayCircle, BookText, Network } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Link } from "wouter";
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

export default function FictionToNonfiction() {
  const [selectedModel, setSelectedModel] = useState<AIModel>("zhi2");
  const [inputText, setInputText] = useState("");
  const [instructions, setInstructions] = useState(DEFAULT_NONFICTION_INSTRUCTIONS);
  const [styleSample, setStyleSample] = useState("");
  const [output, setOutput] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [longDocMode, setLongDocMode] = useState(false);
  const [coherenceProgress, setCoherenceProgress] = useState<CoherenceProgress>(emptyProgress());
  const { toast } = useToast();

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

  const handleConvert = async () => {
    if (!inputText.trim()) {
      toast({
        title: "Input required",
        description: "Please enter some fiction text to convert",
        variant: "destructive",
      });
      return;
    }

    const controller = new AbortController();
    setAbortController(controller);
    setIsProcessing(true);
    setOutput("");

    if (longDocMode) {
      setCoherenceProgress(emptyProgress());
      const chunkBuffer: string[] = [];
      try {
        await runCoherence({
          mode: "defictionalize",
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
        toast({ title: "Converted to Non-fiction!", description: "Long-document coherence pipeline complete." });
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
      const response = await fetch("/api/defictionalize", {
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

      if (!response.ok) {
        const error = await response.text();
        throw new Error(error || `Server error: ${response.status}`);
      }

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
                title: "Converted to Non-fiction!",
                description: "Your fiction has been transformed into an academic essay",
              });
              return;
            }
            
            try {
              const parsed = JSON.parse(data);
              if (parsed.chunk) {
                // Strip markdown headers from the chunk
                const cleanChunk = stripMarkdown(parsed.chunk);
                setOutput(prev => prev + cleanChunk);
                
                await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
              }
              if (parsed.error) {
                throw new Error(parsed.error);
              }
            } catch (e) {
              if (e instanceof Error && e.message !== 'Unexpected end of JSON input') {
                throw e;
              }
            }
          }
        }
      }
    } catch (error: any) {
      if (error.name === 'AbortError') {
        toast({
          title: "Conversion stopped",
          description: "The conversion was cancelled",
        });
      } else {
        toast({
          title: "Conversion failed",
          description: error.message || "Please try again",
          variant: "destructive",
        });
      }
    } finally {
      setIsProcessing(false);
      setAbortController(null);
    }
  };

  const handleStopProcessing = () => {
    if (abortController) {
      abortController.abort();
      setAbortController(null);
      setIsProcessing(false);
    }
  };

  const handleRewrite = async (rewriteInstructions: string) => {
    if (!output.trim()) {
      toast({
        title: "No output to rewrite",
        description: "Please convert some fiction first",
        variant: "destructive",
      });
      return;
    }

    const controller = new AbortController();
    setAbortController(controller);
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
        signal: controller.signal,
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(error || `Server error: ${response.status}`);
      }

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
                description: "Your essay has been updated",
              });
              return;
            }
            
            try {
              const parsed = JSON.parse(data);
              if (parsed.chunk) {
                // Strip markdown headers from the chunk
                const cleanChunk = stripMarkdown(parsed.chunk);
                setOutput(prev => prev + cleanChunk);
                
                await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
              }
              if (parsed.error) {
                throw new Error(parsed.error);
              }
            } catch (e) {
              if (e instanceof Error && e.message !== 'Unexpected end of JSON input') {
                throw e;
              }
            }
          }
        }
      }
    } catch (error: any) {
      if (error.name === 'AbortError') {
        toast({
          title: "Rewrite stopped",
          description: "The rewrite was cancelled",
        });
      } else {
        toast({
          title: "Rewrite failed",
          description: error.message || "Please try again",
          variant: "destructive",
        });
      }
    } finally {
      setIsProcessing(false);
      setAbortController(null);
    }
  };

  const handleClearAll = () => {
    setInputText("");
    setInstructions(DEFAULT_NONFICTION_INSTRUCTIONS);
    setStyleSample("");
    setOutput("");
  };

  const handleDownload = async (format: "txt" | "pdf" | "docx") => {
    if (!output.trim()) {
      toast({
        title: "No output to download",
        description: "Please convert some fiction first",
        variant: "destructive",
      });
      return;
    }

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
      a.download = `nonfiction-essay.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast({
        title: "Download started",
        description: `Your essay is downloading as ${format.toUpperCase()}`,
      });
    } catch (error) {
      toast({
        title: "Download failed",
        description: "Please try again",
        variant: "destructive",
      });
    }
  };

  const handleCopy = () => {
    if (!output.trim()) {
      toast({
        title: "No output to copy",
        description: "Please convert some fiction first",
        variant: "destructive",
      });
      return;
    }

    navigator.clipboard.writeText(output);
    toast({
      title: "Copied to clipboard",
      description: "Essay text has been copied",
    });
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
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <div className="container mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <Link href="/">
              <Button variant="ghost" size="sm" className="mb-2" data-testid="button-back-home">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Fiction Converter
              </Button>
            </Link>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent dark:from-blue-400 dark:to-purple-400">
              Fiction → Non-fiction Converter
            </h1>
            <p className="text-gray-600 dark:text-gray-400 mt-2">
              Transform fictional narratives into rigorous academic essays
            </p>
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
            <ThemeToggle />
          </div>
        </div>

        {/* Model Selector */}
        <div className="mb-6">
          <h2 className="text-sm font-medium text-muted-foreground mb-3">Select AI Model</h2>
          <ModelSelector
            selectedModel={selectedModel}
            onModelChange={setSelectedModel}
          />
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Input Text */}
          <TextBox
            id="fiction-input"
            label="Fiction Input"
            value={inputText}
            onChange={setInputText}
            supportFileUpload
            onFileUpload={(file) => handleFileUpload(file, "input")}
            placeholder="Paste or type your fiction here..."
          />

          {/* Instructions */}
          <TextBox
            id="instructions"
            label="Instructions (Optional)"
            value={instructions}
            onChange={setInstructions}
            placeholder={DEFAULT_NONFICTION_INSTRUCTIONS}
          />

          {/* Style Sample with Preset Selector */}
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold mb-2 text-gray-800 dark:text-gray-200">
                Non-fiction Style Sample (Optional)
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                Choose a preset or upload your own
              </p>
              <Select
                value=""
                onValueChange={(value) => {
                  const preset = NONFICTION_STYLE_PRESETS.find(p => p.name === value);
                  if (preset) {
                    setStyleSample(preset.sample);
                    toast({
                      title: "Style applied",
                      description: `Using ${preset.name} style`,
                    });
                  }
                }}
              >
                <SelectTrigger className="w-full" data-testid="select-nonfiction-style">
                  <SelectValue placeholder="Select a non-fiction style..." />
                </SelectTrigger>
                <SelectContent>
                  {NONFICTION_STYLE_PRESETS.map((preset) => (
                    <SelectItem key={preset.name} value={preset.name}>
                      {preset.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <TextBox
              id="style-sample"
              label=""
              value={styleSample}
              onChange={setStyleSample}
              supportFileUpload
              onFileUpload={(file) => handleFileUpload(file, "style")}
              placeholder="Or paste/upload your own non-fiction style sample..."
            />
          </div>

          {/* Output */}
          <div className="space-y-4">
            <TextBox
              id="nonfiction-output"
              label="Non-fiction Output"
              value={output}
              onChange={setOutput}
              placeholder="Your non-fiction essay will appear here..."
              readOnly
            />
            <div className="flex items-center gap-2">
              <RewriteDialog
                onRewrite={handleRewrite}
                disabled={!output}
                isLoading={isProcessing}
              />
              <OutputActions
                output={output}
                onDownload={handleDownload}
              />
            </div>
          </div>
        </div>

        {/* Long-document coherence toggle */}
        <div className={`rounded-lg border p-4 flex flex-wrap items-center gap-3 mb-4 ${longDocRecommended && !longDocMode ? "border-amber-500/50 bg-amber-500/5" : "border-border"}`}>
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
          <div className="mb-4">
            <CoherencePanel progress={coherenceProgress} active={isProcessing} mode="defictionalize" />
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-4 mb-8">
          <Button
            onClick={handleConvert}
            disabled={isProcessing || !inputText.trim()}
            className="flex-1 h-14 text-lg bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white dark:from-blue-500 dark:to-purple-500 dark:hover:from-blue-600 dark:hover:to-purple-600"
            data-testid="button-convert"
          >
            {isProcessing ? (
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Converting...
              </>
            ) : (
              <>
                <BookOpen className="mr-2 h-5 w-5" />
                Convert to Non-fiction
              </>
            )}
          </Button>
          
          {isProcessing && (
            <Button
              onClick={handleStopProcessing}
              variant="destructive"
              className="h-14"
              data-testid="button-stop"
            >
              <X className="mr-2 h-5 w-5" />
              Stop
            </Button>
          )}

          <Button
            onClick={handleClearAll}
            variant="outline"
            className="h-14"
            data-testid="button-clear"
          >
            <Trash2 className="mr-2 h-5 w-5" />
            Clear All
          </Button>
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
    </div>
  );
}
