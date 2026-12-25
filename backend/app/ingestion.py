from pathlib import Path
from uuid import uuid4
import io
import fitz
from docx import Document
from .config import CHUNK_SIZE, CHUNK_OVERLAP

ALLOWED = {".pdf", ".docx", ".txt"}

def extract_pages(filename: str, raw: bytes):
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED:
        raise ValueError("Supported formats: PDF, DOCX, TXT.")
    pages = []
    if ext == ".pdf":
        pdf = fitz.open(stream=raw, filetype="pdf")
        pages = [{"page": i + 1, "text": p.get_text("text").strip()}
                 for i, p in enumerate(pdf)]
    elif ext == ".docx":
        doc = Document(io.BytesIO(raw))
        text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
        pages = [{"page": 1, "text": text}]
    else:
        pages = [{"page": 1, "text": raw.decode("utf-8", errors="ignore")}]
    pages = [p for p in pages if p["text"].strip()]
    if not pages:
        raise ValueError("No extractable text found. Scanned PDFs require OCR.")
    return pages

def chunk_pages(filename: str, pages: list[dict]):
    output, step = [], CHUNK_SIZE - CHUNK_OVERLAP
    for page in pages:
        text = " ".join(page["text"].split())
        for start in range(0, len(text), step):
            chunk = text[start:start + CHUNK_SIZE].strip()
            if len(chunk) >= 40:
                output.append({
                    "id": str(uuid4()), "text": chunk,
                    "metadata": {"document": filename, "page": page["page"]}
                })
    return output
