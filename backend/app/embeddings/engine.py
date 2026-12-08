import hashlib
import logging
import threading
from typing import Dict, List, Optional, Tuple

import numpy as np

from app.core.config import settings
from app.database.db import DatabaseManager

logger = logging.getLogger(__name__)

MODEL_CATALOG: Dict[str, Dict[str, str]] = {
    "BAAI/bge-small-en-v1.5": {
        "id": "BAAI/bge-small-en-v1.5",
        "name": "BGE Small EN v1.5",
        "language": "English",
        "dimension": "384",
        "description": "High-accuracy, lightweight English retrieval model (default).",
        "query_prefix": "Represent this sentence for searching relevant passages: ",
        "passage_prefix": "",
    },
    "intfloat/multilingual-e5-small": {
        "id": "intfloat/multilingual-e5-small",
        "name": "Multilingual E5 Small",
        "language": "Multilingual (100+ languages)",
        "dimension": "384",
        "description": "Fast multilingual semantic embedding model.",
        "query_prefix": "query: ",
        "passage_prefix": "passage: ",
    },
    "sentence-transformers/all-MiniLM-L6-v2": {
        "id": "sentence-transformers/all-MiniLM-L6-v2",
        "name": "All-MiniLM-L6-v2",
        "language": "English",
        "dimension": "384",
        "description": "Ultra-fast general-purpose sentence embedding model.",
        "query_prefix": "",
        "passage_prefix": "",
    },
}


class EmbeddingEngine:
    """CPU-first Sentence Transformers embedding engine with persistent SQLite caching."""

    def __init__(self, db: DatabaseManager, model_name: Optional[str] = None) -> None:
        self.db = db
        self.model_name = model_name or settings.embedding_model
        self._model = None
        self._dimension: int = int(
            MODEL_CATALOG.get(self.model_name, {}).get("dimension", "384")
        )
        self._lock = threading.RLock()

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    @property
    def dimension(self) -> int:
        return self._dimension

    def set_model(self, model_name: str) -> None:
        with self._lock:
            if model_name != self.model_name:
                self.model_name = model_name
                self._model = None
                self._dimension = int(
                    MODEL_CATALOG.get(model_name, {}).get("dimension", "384")
                )

    def _ensure_loaded(self):
        with self._lock:
            if self._model is None:
                from sentence_transformers import SentenceTransformer

                logger.info("Loading embedding model %s on CPU...", self.model_name)
                try:
                    self._model = SentenceTransformer(
                        self.model_name,
                        device="cpu",
                        cache_folder=str(settings.models_dir),
                        local_files_only=True,
                    )
                except Exception:
                    self._model = SentenceTransformer(
                        self.model_name,
                        device="cpu",
                        cache_folder=str(settings.models_dir),
                        local_files_only=False,
                    )
                dim = self._model.get_sentence_embedding_dimension()
                if dim:
                    self._dimension = int(dim)
                logger.info(
                    "Embedding model %s loaded (dim=%d).", self.model_name, self._dimension
                )
            return self._model

    def warmup(self) -> None:
        self._ensure_loaded()

    def _get_prefixes(self) -> Tuple[str, str]:
        info = MODEL_CATALOG.get(self.model_name, {})
        return info.get("query_prefix", ""), info.get("passage_prefix", "")

    def embed_query(self, query: str) -> np.ndarray:
        model = self._ensure_loaded()
        query_prefix, _ = self._get_prefixes()
        text = f"{query_prefix}{query.strip()}"
        vec = model.encode(
            [text],
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        )[0]
        return vec.astype(np.float32)

    def embed_passages(
        self, texts: List[str], text_hashes: Optional[List[str]] = None, batch_size: int = 32
    ) -> np.ndarray:
        if not texts:
            return np.zeros((0, self._dimension), dtype=np.float32)

        if text_hashes is None:
            text_hashes = [hashlib.sha256(t.encode("utf-8")).hexdigest() for t in texts]

        cached = self.db.get_cached_embeddings(text_hashes, self.model_name)
        missing_indices: List[int] = []
        missing_texts: List[str] = []
        _, passage_prefix = self._get_prefixes()

        for idx, (txt, h) in enumerate(zip(texts, text_hashes)):
            if h not in cached:
                missing_indices.append(idx)
                missing_texts.append(f"{passage_prefix}{txt}")

        if missing_texts:
            model = self._ensure_loaded()
            new_vecs = model.encode(
                missing_texts,
                batch_size=batch_size,
                normalize_embeddings=True,
                convert_to_numpy=True,
                show_progress_bar=False,
            )
            to_cache: List[Tuple[str, np.ndarray]] = []
            for idx, vec in zip(missing_indices, new_vecs):
                v = vec.astype(np.float32)
                h = text_hashes[idx]
                cached[h] = v
                to_cache.append((h, v))
            self.db.save_cached_embeddings(to_cache, self.model_name)

        ordered = np.vstack([cached[h] for h in text_hashes]).astype(np.float32)
        return ordered
