import { type AIModel } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Sparkles, Brain, Zap, Search, AlertTriangle, Flame } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface ModelSelectorProps {
  selectedModel: AIModel;
  onModelChange: (model: AIModel) => void;
}

const models = [
  { id: "zhi1" as AIModel, name: "Zhi 1", icon: Sparkles, description: "⚠️ VERY SLOW", warning: true },
  { id: "zhi2" as AIModel, name: "Zhi 2", icon: Brain, description: "✨ RECOMMENDED - Fast & Precise", recommended: true },
  { id: "zhi3" as AIModel, name: "Zhi 3", icon: Zap, description: "Fast & Efficient" },
  { id: "zhi4" as AIModel, name: "Zhi 4", icon: Search, description: "Research-Focused" },
  { id: "zhi5" as AIModel, name: "Zhi 5", icon: Flame, description: "🔥 Uncensored — Adult / Mature Content", adult: true },
];

export function ModelSelector({ selectedModel, onModelChange }: ModelSelectorProps) {
  return (
    <div className="space-y-3">
      {selectedModel === "zhi1" && (
        <Alert variant="destructive" data-testid="alert-zhi1-slow">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            <strong>Warning:</strong> Zhi 1 is very slow. We recommend using <strong>Zhi 2</strong> for faster, better results.
          </AlertDescription>
        </Alert>
      )}
      {selectedModel === "zhi5" && (
        <Alert className="border-rose-500/60 bg-rose-500/5 text-rose-700 dark:text-rose-300" data-testid="alert-zhi5-adult">
          <Flame className="h-4 w-4" />
          <AlertDescription>
            <strong>Zhi 5 (Venice — Uncensored):</strong> This model is intended for adult / mature literary content. Use responsibly and in accordance with applicable laws.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        {models.map((model) => {
          const Icon = model.icon;
          const isSelected = selectedModel === model.id;
          
          return (
            <Button
              key={model.id}
              variant={isSelected ? "default" : "outline"}
              size="default"
              onClick={() => onModelChange(model.id)}
              data-testid={`button-model-${model.id}`}
              className={`gap-2 hover-elevate active-elevate-2 ${
                model.warning ? 'border-destructive/50 dark:border-destructive/50' : ''
              } ${
                model.recommended ? 'border-primary/50 dark:border-primary/50' : ''
              } ${
                (model as any).adult ? 'border-rose-500/60 dark:border-rose-400/60' : ''
              }`}
            >
              <Icon className="h-4 w-4" />
              <div className="flex flex-col items-start">
                <span className="font-medium">{model.name}</span>
                <span className="text-xs opacity-80">{model.description}</span>
              </div>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
