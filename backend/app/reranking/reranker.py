import logging
import math
import threading
from typing import List, Tuple

from app.core.config import settings

logger = logging.getLogger(__name__)


class CrossEncoderReranker:
    """Optional CPU-compatible Cross-Encoder reranker for top-N candidate passages."""

    def __init__(self, model_name: str | None = None) -> None:
        self.model_name = model_name or settings.reranker_model
        self._model = None
        self._lock = threading.RLock()

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def _ensure_loaded(self):
        with self._lock:
            if self._model is None:
                from sentence_transformers import CrossEncoder

                logger.info("Loading Cross-Encoder reranker %s on CPU...", self.model_name)
                try:
                    self._model = CrossEncoder(
                        self.model_name,
                        device="cpu",
                        cache_folder=str(settings.models_dir),
                        local_files_only=True,
                    )
                except Exception:
                    self._model = CrossEncoder(
                        self.model_name,
                        device="cpu",
                        cache_folder=str(settings.models_dir),
                        local_files_only=False,
                    )
                logger.info("Cross-Encoder reranker loaded.")
            return self._model

    def rerank(self, query: str, passages: List[str]) -> List[Tuple[int, float]]:
        """Return list of (original_index, sigmoid_score) sorted descending."""
        if not passages:
            return []
        model = self._ensure_loaded()
        pairs = [(query, p) for p in passages]
        raw_scores = model.predict(pairs, show_progress_bar=False)
        results: List[Tuple[int, float]] = []
        for idx, raw in enumerate(raw_scores):
            # Convert logit to (0, 1) via sigmoid for clean display
            prob = 1.0 / (1.0 + math.exp(-float(raw)))
            results.append((idx, prob))
        results.sort(key=lambda x: x[1], reverse=True)
        return results
