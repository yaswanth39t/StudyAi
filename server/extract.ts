import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import type { FileType } from '../src/types/study';

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_EXTRACTED_CHARS = 420_000;

const ALLOWED_EXTENSIONS = new Map<string, FileType>([
  ['.pdf', 'pdf'],
  ['.docx', 'docx'],
  ['.txt', 'txt'],
  ['.md', 'md'],
  ['.markdown', 'md'],
]);

export interface ExtractionResult {
  fileType: FileType;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  wordCount: number;
  contentPreview: string;
  extractedText: string;
}

export class FileValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'FileValidationError';
    this.statusCode = statusCode;
  }
}

export function detectFileType(originalName: string): FileType {
  const safeName = originalName.trim().toLowerCase();
  const dotIdx = safeName.lastIndexOf('.');
  if (dotIdx === -1) {
    throw new FileValidationError(
      'Unsupported file format. Please upload a PDF, DOCX, TXT, or Markdown (.md) file.',
      400,
    );
  }
  const ext = safeName.slice(dotIdx);
  const mapped = ALLOWED_EXTENSIONS.get(ext);
  if (!mapped) {
    throw new FileValidationError(
      `Unsupported file format (${ext}). Allowed formats are PDF, DOCX, TXT, and Markdown (.md).`,
      400,
    );
  }
  return mapped;
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countWords(text: string): number {
  if (!text.trim()) return 0;
  return text.trim().split(/\s+/).length;
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  originalName: string,
): Promise<ExtractionResult> {
  if (!buffer || buffer.length === 0) {
    throw new FileValidationError('The uploaded file is empty.', 400);
  }
  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new FileValidationError('File exceeds the 15 MB upload limit.', 413);
  }

  const fileType = detectFileType(originalName);
  let rawText = '';
  let pageCount = 1;

  if (fileType === 'pdf') {
    const uint8 = new Uint8Array(buffer);
    const pdfDoc = await getDocumentProxy(uint8);
    pageCount = pdfDoc.numPages || 1;
    const extracted = await extractText(pdfDoc, { mergePages: true });
    rawText = Array.isArray(extracted.text)
      ? extracted.text.join('\n\n')
      : String(extracted.text ?? '');

    const cleanedPdf = normalizeExtractedText(rawText);
    // Scanned PDF detection: document has pages but almost no selectable text
    if (cleanedPdf.length < 40 && pageCount > 0) {
      throw new FileValidationError(
        'This PDF appears to be scanned or image-based with no selectable text. OCR is not currently configured on this server. Please upload a text-selectable PDF, DOCX, TXT, or Markdown file.',
        422,
      );
    }
    rawText = cleanedPdf;
  } else if (fileType === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    rawText = normalizeExtractedText(result.value || '');
    pageCount = Math.max(1, Math.ceil(countWords(rawText) / 350));
    if (!rawText) {
      throw new FileValidationError(
        'No readable text could be extracted from this DOCX document.',
        422,
      );
    }
  } else {
    rawText = normalizeExtractedText(buffer.toString('utf-8'));
    pageCount = Math.max(1, Math.ceil(countWords(rawText) / 350));
    if (!rawText) {
      throw new FileValidationError('The uploaded text file contains no readable content.', 422);
    }
  }

  const truncated =
    rawText.length > MAX_EXTRACTED_CHARS
      ? rawText.slice(0, MAX_EXTRACTED_CHARS)
      : rawText;

  const words = countWords(truncated);
  const preview = truncated.slice(0, 600).replace(/\n+/g, ' ').trim();

  return {
    fileType,
    fileName: originalName.replace(/[\\/]/g, '_').slice(0, 240),
    fileSizeBytes: buffer.length,
    pageCount,
    wordCount: words,
    contentPreview: preview,
    extractedText: truncated,
  };
}
