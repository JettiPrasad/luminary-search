import logging
import re
import threading
from pathlib import Path
from typing import List, Optional, Set, Tuple

import faiss
import numpy as np

from app.core.config import settings

logger = logging.getLogger(__name__)


class FAISSVectorStore:
    """Persistent FAISS IndexIDMap2(IndexFlatIP) vector store for cosine similarity search."""

    def __init__(self, dimension: int = 384, model_name: str = "") -> None:
        self.dimension = dimension
        self.model_name = model_name or settings.embedding_model
        self._lock = threading.RLock()
        self._index: Optional[faiss.IndexIDMap2] = None
        self._load_or_create()

    @property
    def index_path(self) -> Path:
        safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", self.model_name)
        return settings.indexes_dir / f"faiss_{safe_name}.index"

    def _create_empty_index(self) -> faiss.IndexIDMap2:
        base = faiss.IndexFlatIP(self.dimension)
        return faiss.IndexIDMap2(base)

    def _load_or_create(self) -> None:
        with self._lock:
            self.index_path.parent.mkdir(parents=True, exist_ok=True)
            if self.index_path.exists():
                try:
                    loaded = faiss.read_index(str(self.index_path))
                    if loaded.d == self.dimension:
                        self._index = loaded
                        logger.info(
                            "Loaded FAISS index from %s (%d vectors).",
                            self.index_path.name,
                            self._index.ntotal,
                        )
                        return
                except Exception as exc:
                    logger.warning("Could not load FAISS index (%s); creating fresh.", exc)
            self._index = self._create_empty_index()

    def switch_model(self, model_name: str, dimension: int) -> None:
        with self._lock:
            self.model_name = model_name
            self.dimension = dimension
            self._load_or_create()

    def save(self) -> None:
        with self._lock:
            if self._index is not None:
                faiss.write_index(self._index, str(self.index_path))

    def count(self) -> int:
        with self._lock:
            return int(self._index.ntotal) if self._index is not None else 0

    def add(self, vector_ids: List[int], vectors: np.ndarray) -> None:
        if not vector_ids or vectors.shape[0] == 0:
            return
        with self._lock:
            assert self._index is not None
            ids_arr = np.array(vector_ids, dtype=np.int64)
            vecs_arr = np.ascontiguousarray(vectors, dtype=np.float32)
            # Remove any existing IDs before adding to prevent duplicates
            try:
                self._index.remove_ids(ids_arr)
            except Exception:
                pass
            self._index.add_with_ids(vecs_arr, ids_arr)
            self.save()

    def remove(self, vector_ids: List[int]) -> None:
        if not vector_ids:
            return
        with self._lock:
            assert self._index is not None
            if self._index.ntotal == 0:
                return
            ids_arr = np.array(vector_ids, dtype=np.int64)
            self._index.remove_ids(ids_arr)
            self.save()

    def reset(self) -> None:
        with self._lock:
            self._index = self._create_empty_index()
            self.save()

    def search(
        self,
        query_vector: np.ndarray,
        top_k: int = 25,
        allowed_vector_ids: Optional[Set[int]] = None,
    ) -> List[Tuple[int, float]]:
        with self._lock:
            assert self._index is not None
            if self._index.ntotal == 0:
                return []

            q = np.ascontiguousarray(query_vector.reshape(1, -1), dtype=np.float32)
            fetch_k = min(
                self._index.ntotal,
                top_k * 5 if allowed_vector_ids is not None else top_k,
            )
            if allowed_vector_ids is not None and len(allowed_vector_ids) == 0:
                return []

            scores, ids = self._index.search(q, fetch_k)
            results: List[Tuple[int, float]] = []
            for vid, score in zip(ids[0], scores[0]):
                if vid == -1:
                    continue
                vid_int = int(vid)
                if allowed_vector_ids is not None and vid_int not in allowed_vector_ids:
                    continue
                results.append((vid_int, float(score)))
                if len(results) >= top_k:
                    break
            return results
