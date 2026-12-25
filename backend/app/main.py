from pathlib import Path
import logging
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from .ingestion import extract_pages, chunk_pages, ALLOWED
from .store import add_chunks, documents, delete_document
from .rag import ask
from .config import CORS_ORIGINS

logger = logging.getLogger(__name__)
app = FastAPI(title="DocuMind AI API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS,
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

class ChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=4000)

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/api/documents/upload")
async def upload(files: list[UploadFile] = File(...)):
    results = []
    for file in files:
        name = Path(file.filename or "upload").name
        if Path(name).suffix.lower() not in ALLOWED:
            raise HTTPException(400, f"Unsupported file: {name}")
        raw = await file.read()
        if len(raw) > 15 * 1024 * 1024:
            raise HTTPException(413, f"{name} exceeds 15 MB.")
        try:
            pages = extract_pages(name, raw)
            chunks = chunk_pages(name, pages)
            add_chunks(chunks)
            results.append({"filename": name, "pages": len(pages), "chunks": len(chunks)})
        except ValueError as exc:
            raise HTTPException(400, f"{name}: {exc}")
    return {"uploaded": results}

@app.get("/api/documents")
def list_docs():
    return {"documents": documents()}

@app.delete("/api/documents/{filename}")
def remove_doc(filename: str):
    delete_document(filename)
    return {"deleted": filename}

@app.post("/api/chat")
def chat(request: ChatRequest):
    try:
        return ask(request.question)
    except RuntimeError as exc:
        raise HTTPException(500, str(exc))
    except Exception as exc:
        logger.exception("Chat answer generation failed")
        raise HTTPException(
            502, "Answer generation failed. Check the backend log for details."
        ) from exc
