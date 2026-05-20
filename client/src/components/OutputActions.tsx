import { Button } from "@/components/ui/button";
import { Copy, Download, FileText, FileType } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";

interface OutputActionsProps {
  output: string;
  onDownload: (format: "txt" | "pdf" | "docx") => void;
}

export function OutputActions({ output, onDownload }: OutputActionsProps) {
  const { toast } = useToast();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
      toast({
        title: "Copied!",
        description: "Output copied to clipboard",
      });
    } catch (error) {
      toast({
        title: "Failed to copy",
        description: "Please try again",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="flex gap-2">
      <Button
        variant="outline"
        size="default"
        onClick={handleCopy}
        disabled={!output}
        data-testid="button-copy-output"
        className="gap-2 hover-elevate active-elevate-2"
      >
        <Copy className="h-4 w-4" />
        Copy
      </Button>
      
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="default"
            disabled={!output}
            data-testid="button-download-output"
            className="gap-2 hover-elevate active-elevate-2"
          >
            <Download className="h-4 w-4" />
            Download
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={() => onDownload("txt")} data-testid="option-download-txt">
            <FileText className="h-4 w-4 mr-2" />
            Download as TXT
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onDownload("pdf")} data-testid="option-download-pdf">
            <FileType className="h-4 w-4 mr-2" />
            Download as PDF
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onDownload("docx")} data-testid="option-download-docx">
            <FileType className="h-4 w-4 mr-2" />
            Download as DOCX
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
