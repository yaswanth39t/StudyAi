"""File validation and text extraction for PDF, DOCX, TXT, and Markdown."""

from __future__ import annotations

import io
import os
import re
from dataclasses import dataclass

from config import config


class FileExtractionError(ValueError):
    """Raised when uploaded file validation or text extraction fails."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass
class ExtractedDocument:
    file_name: str
    file_type: str
    file_size_bytes: int
    page_count: int
    word_count: int
    extracted_text: str


def validate_filename_and_size(filename: str, size_bytes: int) -> str:
    if not filename or "." not in filename:
        raise FileExtractionError(
            "Unsupported file format. Upload PDF, DOCX, TXT, or Markdown (.md).", 400
        )
    ext = os.path.splitext(filename.lower())[1]
    if ext not in config.ALLOWED_EXTENSIONS:
        raise FileExtractionError(
            f"Unsupported file format ({ext}). Allowed: PDF, DOCX, TXT, MD.", 400
        )
    if size_bytes <= 0:
        raise FileExtractionError("Uploaded file is empty.", 400)
    if size_bytes > config.MAX_UPLOAD_BYTES:
        raise FileExtractionError("Uploaded file exceeds the 15 MB limit.", 413)
    return "md" if ext == ".markdown" else ext.lstrip(".")


def _normalize_text(raw: str) -> str:
    cleaned = raw.replace("\x00", "").replace("\r\n", "\n")
    cleaned = re.sub(r"[ \t]+\n", "\n", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def extract_text(file_bytes: bytes, filename: str) -> ExtractedDocument:
    file_type = validate_filename_and_size(filename, len(file_bytes))
    page_count = 1
    raw_text = ""

    if file_type == "pdf":
        try:
            from pypdf import PdfReader  # type: ignore
        except ImportError as exc:
            raise FileExtractionError(
                "PyPDF is not installed. Run pip install -r backend/requirements.txt.", 500
            ) from exc
        reader = PdfReader(io.BytesIO(file_bytes))
        page_count = max(1, len(reader.pages))
        raw_text = "\n\n".join((page.extract_text() or "") for page in reader.pages)
        raw_text = _normalize_text(raw_text)
        if len(raw_text) < 40 and page_count > 0:
            raise FileExtractionError(
                "This PDF appears to be scanned with no selectable text. OCR is not configured.",
                422,
            )
    elif file_type == "docx":
        try:
            from docx import Document  # type: ignore
        except ImportError as exc:
            raise FileExtractionError(
                "python-docx is not installed. Run pip install -r backend/requirements.txt.", 500
            ) from exc
        doc = Document(io.BytesIO(file_bytes))
        raw_text = _normalize_text("\n".join(p.text for p in doc.paragraphs))
        if not raw_text:
            raise FileExtractionError("No readable text found in this DOCX file.", 422)
        page_count = max(1, (len(raw_text.split()) + 349) // 350)
    else:
        raw_text = _normalize_text(file_bytes.decode("utf-8", errors="replace"))
        if not raw_text:
            raise FileExtractionError("No readable text found in this file.", 422)
        page_count = max(1, (len(raw_text.split()) + 349) // 350)

    safe_name = os.path.basename(filename)[:240]
    return ExtractedDocument(
        file_name=safe_name,
        file_type=file_type,
        file_size_bytes=len(file_bytes),
        page_count=page_count,
        word_count=len(raw_text.split()),
        extracted_text=raw_text,
    )
