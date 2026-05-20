import { useState, useRef, useEffect } from "react";
import { type ChatMessage, type AIModel } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Send, ArrowUp, ArrowDown, Loader2 } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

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

interface AIChatProps {
  model: AIModel;
  onSendToInput: (text: string) => void;
  outputText: string;
  onSendMessage: (message: string, history: ChatMessage[]) => Promise<ChatMessage>;
}

export function AIChat({ model, onSendToInput, outputText, onSendMessage }: AIChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: input,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMessage]);
    const userInput = input;
    setInput("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userInput,
          history: messages,
          model: model,
        }),
      });

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      
      if (!reader) throw new Error("No reader available");

      let messageId = "";
      let timestamp = 0;
      let content = "";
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
              // Message already added during streaming, just finish
              setIsLoading(false);
              return;
            }
            
            try {
              const parsed = JSON.parse(data);
              if (parsed.id) {
                messageId = parsed.id;
                timestamp = parsed.timestamp;
              } else if (parsed.chunk) {
                const cleanChunk = stripMarkdown(parsed.chunk);
                content += cleanChunk;
                setMessages((prev) => {
                  const newMessages = [...prev];
                  const lastMessage = newMessages[newMessages.length - 1];
                  if (lastMessage && lastMessage.role === "assistant" && lastMessage.id === messageId) {
                    lastMessage.content = content;
                  } else {
                    newMessages.push({
                      id: messageId,
                      role: "assistant",
                      content: content,
                      timestamp: timestamp,
                    });
                  }
                  return newMessages;
                });
                await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
              }
            } catch (e) {
              // Skip invalid JSON
            }
          }
        }
      }
    } catch (error) {
      console.error("Failed to send message:", error);
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSendLastMessageToInput = () => {
    const lastAssistantMessage = [...messages]
      .reverse()
      .find((m) => m.role === "assistant");
    if (lastAssistantMessage) {
      onSendToInput(lastAssistantMessage.content);
    }
  };

  return (
    <Card className="p-6">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">AI Chat Interface</h3>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSendLastMessageToInput}
              disabled={!messages.some((m) => m.role === "assistant")}
              data-testid="button-chat-to-input"
              className="gap-2 hover-elevate active-elevate-2"
            >
              <ArrowUp className="h-4 w-4" />
              To Input Box
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onSendToInput(outputText)}
              disabled={!outputText}
              data-testid="button-output-to-chat"
              className="gap-2 hover-elevate active-elevate-2"
            >
              <ArrowDown className="h-4 w-4" />
              From Output Box
            </Button>
          </div>
        </div>

        <ScrollArea className="h-[400px] pr-4" ref={scrollRef}>
          <div className="flex flex-col gap-4">
            {messages.length === 0 ? (
              <div className="flex items-center justify-center h-full text-muted-foreground text-center py-12">
                <div>
                  <p className="text-lg font-medium mb-2">Start a conversation</p>
                  <p className="text-sm">
                    Chat freely with the AI to generate ideas, get feedback, or refine your content
                  </p>
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                  data-testid={`message-${message.role}`}
                >
                  <div
                    className={`max-w-[80%] rounded-xl px-4 py-3 ${
                      message.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "bg-card border"
                    }`}
                  >
                    <p className="text-base leading-relaxed whitespace-pre-wrap">
                      {message.content}
                    </p>
                  </div>
                </div>
              ))
            )}
            {isLoading && (
              <div className="flex justify-start" data-testid="message-loading">
                <div className="bg-card border rounded-xl px-4 py-3 flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="text-muted-foreground">Thinking...</span>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="flex gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Type your message here... (Shift+Enter for new line)"
            className="min-h-[80px] resize-none"
            disabled={isLoading}
            data-testid="textarea-chat-input"
          />
          <Button
            onClick={handleSend}
            disabled={!input.trim() || isLoading}
            size="icon"
            data-testid="button-send-chat"
            className="h-[80px] w-[80px] hover-elevate active-elevate-2"
          >
            <Send className="h-5 w-5" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
