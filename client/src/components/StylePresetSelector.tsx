import { DEFAULT_STYLE_SAMPLES, type StylePreset } from "@shared/schema";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { BookOpen } from "lucide-react";

interface StylePresetSelectorProps {
  onSelect: (preset: StylePreset) => void;
}

export function StylePresetSelector({ onSelect }: StylePresetSelectorProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="style-preset" className="text-sm font-medium flex items-center gap-2">
        <BookOpen className="h-4 w-4" />
        Choose a Preset Style
      </Label>
      <Select
        onValueChange={(value) => {
          const preset = DEFAULT_STYLE_SAMPLES.find((s) => s.id === value);
          if (preset) onSelect(preset);
        }}
      >
        <SelectTrigger id="style-preset" data-testid="select-style-preset" className="hover-elevate">
          <SelectValue placeholder="Select a writing style..." />
        </SelectTrigger>
        <SelectContent>
          {DEFAULT_STYLE_SAMPLES.map((preset) => (
            <SelectItem key={preset.id} value={preset.id} data-testid={`option-style-${preset.id}`}>
              <div className="flex flex-col">
                <span className="font-medium">{preset.name}</span>
                <span className="text-xs text-muted-foreground">{preset.author}</span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
