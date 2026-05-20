import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Upload, FileText, Copy, Trash2 } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

interface TextBoxProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  supportFileUpload?: boolean;
  onFileUpload?: (file: File) => void;
  readOnly?: boolean;
  minHeight?: string;
}

export function TextBox({
  id,
  label,
  value,
  onChange,
  placeholder,
  supportFileUpload,
  onFileUpload,
  readOnly,
  minHeight = "min-h-[400px]",
}: TextBoxProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onFileUpload) {
      onFileUpload(file);
    }
  };

  const handleCopy = async () => {
    if (!value) {
      toast({
        title: "Nothing to copy",
        description: "This text box is empty",
        variant: "destructive",
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      toast({
        title: "Copied!",
        description: "Text copied to clipboard",
      });
    } catch (err) {
      toast({
        title: "Copy failed",
        description: "Please try again",
        variant: "destructive",
      });
    }
  };

  const handleDelete = () => {
    onChange("");
    toast({
      title: "Cleared",
      description: "Text box has been cleared",
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Label htmlFor={id} className="text-base font-semibold">
          {label}
        </Label>
        <div className="flex gap-2">
          {supportFileUpload && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                data-testid={`button-upload-${id}`}
                className="gap-2 hover-elevate active-elevate-2"
              >
                <Upload className="h-4 w-4" />
                Upload File
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.pdf,.doc,.docx"
                onChange={handleFileChange}
                className="hidden"
                data-testid={`input-file-${id}`}
              />
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopy}
            disabled={!value}
            data-testid={`button-copy-${id}`}
            className="gap-2 hover-elevate active-elevate-2"
          >
            <Copy className="h-4 w-4" />
            Copy
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDelete}
            disabled={!value || readOnly}
            data-testid={`button-delete-${id}`}
            className="gap-2 hover-elevate active-elevate-2"
          >
            <Trash2 className="h-4 w-4" />
            Delete
          </Button>
        </div>
      </div>
      <div className="relative">
        <Textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          readOnly={readOnly}
          data-testid={`textarea-${id}`}
          className={`${minHeight} text-lg leading-relaxed resize-none focus-visible:ring-2 focus-visible:ring-primary`}
        />
        {!value && !readOnly && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="text-muted-foreground/40 text-center">
              <FileText className="h-12 w-12 mx-auto mb-2" />
              <p className="text-sm">
                {supportFileUpload
                  ? "Type, paste, or upload text"
                  : "Enter your text here"}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
