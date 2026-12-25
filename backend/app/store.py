import chromadb
from sentence_transformers import SentenceTransformer
from .config import CHROMA_PATH

_model = None
_collection = None

def collection():
    global _collection
    if _collection is None:
        client = chromadb.PersistentClient(path=CHROMA_PATH)
        _collection = client.get_or_create_collection(
            "documind", metadata={"hnsw:space": "cosine"})
    return _collection

def model():
    global _model
    if _model is None:
        _model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
    return _model

def add_chunks(chunks):
    if not chunks:
        return
    vectors = model().encode([x["text"] for x in chunks],
                             normalize_embeddings=True).tolist()
    collection().add(
        ids=[x["id"] for x in chunks],
        documents=[x["text"] for x in chunks],
        metadatas=[x["metadata"] for x in chunks],
        embeddings=vectors
    )

def retrieve(question, k=5):
    col = collection()
    count = col.count()
    if count == 0:
        return []
    vector = model().encode([question], normalize_embeddings=True).tolist()[0]
    result = col.query(query_embeddings=[vector], n_results=min(k, count),
                       include=["documents", "metadatas", "distances"])
    return [{"text": d, "metadata": m, "score": round(1-float(dist), 4)}
            for d, m, dist in zip(result["documents"][0],
                                  result["metadatas"][0],
                                  result["distances"][0])]

def documents():
    data = collection().get(include=["metadatas"])
    counts = {}
    for meta in data.get("metadatas", []):
        name = meta.get("document", "Unknown")
        counts[name] = counts.get(name, 0) + 1
    return [{"name": n, "chunks": c} for n, c in sorted(counts.items())]

def delete_document(name):
    collection().delete(where={"document": name})
