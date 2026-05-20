import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RefreshCw } from "lucide-react";

interface RewriteDialogProps {
  onRewrite: (instructions: string) => void;
  disabled: boolean;
  isLoading: boolean;
}

export function RewriteDialog({ onRewrite, disabled, isLoading }: RewriteDialogProps) {
  const [open, setOpen] = useState(false);
  const [instructions, setInstructions] = useState("");

  const handleRewrite = () => {
    if (instructions.trim()) {
      onRewrite(instructions);
      setOpen(false);
      setInstructions("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="default"
          size="default"
          disabled={disabled || isLoading}
          data-testid="button-rewrite-output"
          className="gap-2 hover-elevate active-elevate-2"
        >
          <RefreshCw className="h-4 w-4" />
          Rewrite Output
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Rewrite Instructions</DialogTitle>
          <DialogDescription>
            Tell the AI how you'd like to modify the current output. For example: "Make it shorter", "Add more dialogue", "Change the ending to be happier", etc.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="rewrite-instructions">Your Instructions</Label>
            <Textarea
              id="rewrite-instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="I like the story, but I want you to make the character smarter and add a plot twist at the end..."
              className="min-h-[200px] text-base"
              data-testid="textarea-rewrite-instructions"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            data-testid="button-cancel-rewrite"
            className="hover-elevate active-elevate-2"
          >
            Cancel
          </Button>
          <Button
            onClick={handleRewrite}
            disabled={!instructions.trim()}
            data-testid="button-confirm-rewrite"
            className="hover-elevate active-elevate-2"
          >
            Rewrite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
