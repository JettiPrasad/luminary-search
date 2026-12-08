import re
import threading
from typing import Dict, List, Optional, Set, Tuple

from rank_bm25 import BM25Okapi

from app.database.db import DatabaseManager

_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "he",
    "in", "is", "it", "its", "of", "on", "or", "that", "the", "to", "was", "were",
    "will", "with", "what", "which", "who", "whom", "this", "these", "those",
    "how", "why", "when", "where", "do", "does", "did", "can", "could", "would",
    "should", "explain", "find", "describe", "tell", "me", "about",
}


def tokenize(text: str, remove_stopwords: bool = False) -> List[str]:
    tokens = re.findall(r"[a-z0-9]+(?:[-_][a-z0-9]+)*|[a-z0-9]+", text.lower())
    if remove_stopwords:
        filtered = [t for t in tokens if t not in _STOPWORDS and len(t) > 1]
        return filtered if filtered else tokens
    return tokens


class BM25Index:
    """In-memory BM25Okapi lexical index synchronized with SQLite chunks."""

    def __init__(self, db: DatabaseManager) -> None:
        self.db = db
        self._lock = threading.RLock()
        self._bm25: Optional[BM25Okapi] = None
        self._vector_ids: List[int] = []
        self._chunk_meta: Dict[int, Dict] = {}
        self.rebuild()

    def rebuild(self) -> None:
        with self._lock:
            rows = self.db.get_all_chunks_for_bm25()
            self._vector_ids = []
            self._chunk_meta = {}
            corpus: List[List[str]] = []
            for r in rows:
                vid = int(r["vector_id"])
                combined = f"{r.get('section_heading') or ''} {r['text']}"
                tokens = tokenize(combined)
                if not tokens:
                    tokens = ["_empty_"]
                self._vector_ids.append(vid)
                self._chunk_meta[vid] = r
                corpus.append(tokens)

            if corpus:
                self._bm25 = BM25Okapi(corpus)
            else:
                self._bm25 = None

    def get_allowed_vector_ids(
        self,
        document_ids: Optional[List[str]] = None,
        file_types: Optional[List[str]] = None,
        collection: Optional[str] = None,
    ) -> Optional[Set[int]]:
        if not document_ids and not file_types and not collection:
            return None

        doc_set = set(document_ids) if document_ids else None
        ft_set = {ft.lower().lstrip(".") for ft in file_types} if file_types else None
        allowed: Set[int] = set()

        with self._lock:
            for vid, meta in self._chunk_meta.items():
                if doc_set is not None and meta["document_id"] not in doc_set:
                    continue
                if ft_set is not None and meta["file_type"].lower().lstrip(".") not in ft_set:
                    continue
                if collection and meta["collection"] != collection:
                    continue
                allowed.add(vid)
        return allowed

    def search(
        self,
        query: str,
        top_k: int = 25,
        allowed_vector_ids: Optional[Set[int]] = None,
    ) -> List[Tuple[int, float]]:
        with self._lock:
            if self._bm25 is None or not self._vector_ids:
                return []
            if allowed_vector_ids is not None and len(allowed_vector_ids) == 0:
                return []

            q_tokens = tokenize(query, remove_stopwords=True)
            if not q_tokens:
                return []

            scores = self._bm25.get_scores(q_tokens)
            scored: List[Tuple[int, float]] = []
            for vid, score in zip(self._vector_ids, scores):
                if score <= 0.0:
                    continue
                if allowed_vector_ids is not None and vid not in allowed_vector_ids:
                    continue
                scored.append((vid, float(score)))

            scored.sort(key=lambda x: x[1], reverse=True)
            return scored[:top_k]
