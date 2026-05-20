import * as pdfParse from "pdf-parse";
import mammoth from "mammoth";
import { Document, Packer, Paragraph, TextRun } from "docx";
import jsPDF from "jspdf";

// Extract text from PDF
export async function extractPdfText(buffer: Buffer): Promise<string> {
  const data = await (pdfParse as any).default(buffer);
  return data.text;
}

// Extract text from Word document
export async function extractWordText(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

// Extract text from TXT
export function extractTxtText(buffer: Buffer): string {
  return buffer.toString("utf-8");
}

// Generate Word document
export async function generateWordDocument(text: string): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: text.split("\n\n").map(
          (paragraph) =>
            new Paragraph({
              children: [new TextRun(paragraph)],
              spacing: {
                after: 200,
              },
            })
        ),
      },
    ],
  });

  return await Packer.toBuffer(doc);
}

// Generate PDF document
export function generatePdfDocument(text: string): Buffer {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 20;
  const maxWidth = pageWidth - 2 * margin;
  
  const lines = doc.splitTextToSize(text, maxWidth);
  let yPosition = 20;
  const lineHeight = 7;
  const pageHeight = doc.internal.pageSize.getHeight();

  lines.forEach((line: string) => {
    if (yPosition + lineHeight > pageHeight - margin) {
      doc.addPage();
      yPosition = 20;
    }
    doc.text(line, margin, yPosition);
    yPosition += lineHeight;
  });

  return Buffer.from(doc.output("arraybuffer"));
}

// Generate TXT document
export function generateTxtDocument(text: string): Buffer {
  return Buffer.from(text, "utf-8");
}
