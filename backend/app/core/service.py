import hashlib
import logging
import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Dict, List, Optional

from app.chunking.chunker import IntelligentChunker
from app.core.config import settings
from app.database.db import DatabaseManager
from app.embeddings.engine import MODEL_CATALOG, EmbeddingEngine
from app.ingestion.base import ExtractionError
from app.ingestion.registry import extractor_registry
from app.models.schemas import (
    DocumentStatus,
    DocumentUploadItem,
    SettingsResponse,
    SettingsUpdate,
)
from app.preprocessing.cleaner import preprocess_document
from app.reranking.reranker import CrossEncoderReranker
from app.retrieval.bm25_index import BM25Index
from app.retrieval.hybrid_search import HybridSearchEngine
from app.retrieval.vector_store import FAISSVectorStore

logger = logging.getLogger(__name__)


def sanitize_filename(filename: str) -> str:
    base = Path(filename).name
    cleaned = re.sub(r"[^a-zA-Z0-9._\- ()]", "_", base).strip()
    return cleaned or f"document_{uuid.uuid4().hex[:8]}"


class SearchEngineService:
    """Central application service coordinating ingestion, indexing, search, and settings."""

    def __init__(self, db: Optional[DatabaseManager] = None) -> None:
        self.db = db or DatabaseManager()
        self._load_persisted_settings()

        self.embedder = EmbeddingEngine(self.db, model_name=settings.embedding_model)
        self.vector_store = FAISSVectorStore(
            dimension=self.embedder.dimension,
            model_name=settings.embedding_model,
        )
        self.bm25_index = BM25Index(self.db)
        self.reranker = CrossEncoderReranker(model_name=settings.reranker_model)
        self.search_engine = HybridSearchEngine(
            db=self.db,
            embedder=self.embedder,
            vector_store=self.vector_store,
            bm25_index=self.bm25_index,
            reranker=self.reranker,
        )
        self._executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="indexer")

    def _load_persisted_settings(self) -> None:
        saved = self.db.get_all_settings()
        if "embedding_model" in saved and saved["embedding_model"] in MODEL_CATALOG:
            settings.embedding_model = saved["embedding_model"]
        if "reranker_enabled" in saved:
            settings.reranker_enabled = saved["reranker_enabled"].lower() == "true"
        if "chunk_size" in saved:
            settings.chunk_size = int(saved["chunk_size"])
        if "chunk_overlap" in saved:
            settings.chunk_overlap = int(saved["chunk_overlap"])
        if "default_semantic_k" in saved:
            settings.default_semantic_k = int(saved["default_semantic_k"])
        if "default_lexical_k" in saved:
            settings.default_lexical_k = int(saved["default_lexical_k"])
        if "default_top_k" in saved:
            settings.default_top_k = int(saved["default_top_k"])
        if "default_similarity_threshold" in saved:
            settings.default_similarity_threshold = float(saved["default_similarity_threshold"])
        if "ocr_enabled" in saved:
            settings.ocr_enabled = saved["ocr_enabled"].lower() == "true"

    def shutdown(self) -> None:
        self._executor.shutdown(wait=False)

    def handle_upload(
        self,
        filename: str,
        content: bytes,
        collection: str = "General",
        run_async: bool = True,
    ) -> DocumentUploadItem:
        safe_name = sanitize_filename(filename)
        ext = Path(safe_name).suffix.lower()

        if ext not in settings.allowed_extensions or not extractor_registry.is_supported(ext):
            return DocumentUploadItem(
                filename=safe_name,
                status="rejected",
                message=f"Unsupported file extension '{ext}'.",
            )

        max_bytes = settings.max_file_size_mb * 1024 * 1024
        if len(content) == 0:
            return DocumentUploadItem(
                filename=safe_name,
                status="rejected",
                message="File is empty (0 bytes).",
            )
        if len(content) > max_bytes:
            return DocumentUploadItem(
                filename=safe_name,
                status="rejected",
                message=f"File exceeds {settings.max_file_size_mb} MB limit.",
            )

        content_hash = hashlib.sha256(content).hexdigest()
        existing = self.db.get_document_by_hash(content_hash)
        if existing:
            return DocumentUploadItem(
                document_id=existing["id"],
                filename=safe_name,
                status="duplicate",
                message=f"Duplicate of already indexed document '{existing['filename']}'.",
                duplicate_of=existing["id"],
            )

        doc_id = uuid.uuid4().hex[:12]
        stored_name = f"{doc_id}_{safe_name}"
        dest_path = (settings.documents_dir / stored_name).resolve()
        if settings.documents_dir.resolve() not in dest_path.parents:
            return DocumentUploadItem(
                filename=safe_name,
                status="rejected",
                message="Invalid file path.",
            )

        dest_path.write_bytes(content)

        self.db.insert_document(
            doc_id=doc_id,
            filename=safe_name,
            file_path=str(dest_path),
            file_type=ext.lstrip("."),
            file_size=len(content),
            content_hash=content_hash,
            collection=collection.strip() or "General",
            status=DocumentStatus.QUEUED.value,
        )

        if run_async:
            self._executor.submit(self.process_document, doc_id)
        else:
            self.process_document(doc_id)

        return DocumentUploadItem(
            document_id=doc_id,
            filename=safe_name,
            status="queued" if run_async else "indexed",
            message="Accepted for background indexing." if run_async else "Indexed successfully.",
        )

    def process_document(self, doc_id: str) -> None:
        doc = self.db.get_document(doc_id)
        if not doc:
            return

        file_path = Path(doc["file_path"])
        self.db.update_document_status(doc_id, DocumentStatus.PROCESSING.value)

        try:
            # Remove old chunks/vectors if re-indexing
            old_vids = self.db.delete_chunks_for_document(doc_id)
            if old_vids:
                self.vector_store.remove(old_vids)

            extracted = extractor_registry.extract(file_path)
            cleaned = preprocess_document(extracted)

            chunker = IntelligentChunker(
                chunk_size=settings.chunk_size,
                chunk_overlap=settings.chunk_overlap,
            )
            chunks = chunker.chunk_document(doc_id, cleaned)
            if not chunks:
                raise ExtractionError("Document produced zero indexable text chunks.")

            chunk_dicts = [
                {
                    "chunk_id": c.chunk_id,
                    "document_id": c.document_id,
                    "chunk_index": c.chunk_index,
                    "text": c.text,
                    "section_heading": c.section_heading,
                    "page_number": c.page_number,
                    "char_start": c.char_start,
                    "char_end": c.char_end,
                    "word_count": c.word_count,
                    "text_hash": c.text_hash,
                }
                for c in chunks
            ]

            texts = [c.text for c in chunks]
            hashes = [c.text_hash for c in chunks]
            vectors = self.embedder.embed_passages(texts, hashes)

            vector_ids = self.db.insert_chunks(chunk_dicts)
            self.vector_store.add(vector_ids, vectors)

            total_words = sum(c.word_count for c in chunks)
            meta = dict(extracted.metadata or {})
            if extracted.warnings:
                meta["warnings"] = extracted.warnings

            self.db.update_document_status(
                doc_id=doc_id,
                status=DocumentStatus.INDEXED.value,
                error_message=None,
                page_count=cleaned.page_count,
                chunk_count=len(chunks),
                word_count=total_words,
                metadata=meta,
            )
            self.bm25_index.rebuild()
            logger.info(
                "Indexed document %s (%s): %d chunks, %d words.",
                doc["filename"],
                doc_id,
                len(chunks),
                total_words,
            )
        except Exception as exc:
            logger.exception("Failed to index document %s (%s): %s", doc["filename"], doc_id, exc)
            self.db.update_document_status(
                doc_id=doc_id,
                status=DocumentStatus.FAILED.value,
                error_message=str(exc),
                chunk_count=0,
            )
            self.bm25_index.rebuild()

    def reindex_document(self, doc_id: str, run_async: bool = True) -> bool:
        doc = self.db.get_document(doc_id)
        if not doc:
            return False
        self.db.update_document_status(doc_id, DocumentStatus.QUEUED.value)
        if run_async:
            self._executor.submit(self.process_document, doc_id)
        else:
            self.process_document(doc_id)
        return True

    def delete_document(self, doc_id: str) -> bool:
        doc = self.db.get_document(doc_id)
        if not doc:
            return False
        vector_ids = self.db.delete_document(doc_id)
        if vector_ids:
            self.vector_store.remove(vector_ids)
        self.bm25_index.rebuild()

        file_path = Path(doc["file_path"])
        try:
            if file_path.exists() and settings.documents_dir.resolve() in file_path.resolve().parents:
                file_path.unlink()
        except Exception as exc:
            logger.warning("Could not delete file %s: %s", file_path, exc)
        return True

    def get_settings(self) -> SettingsResponse:
        return SettingsResponse(
            embedding_model=settings.embedding_model,
            available_embedding_models=list(MODEL_CATALOG.values()),
            reranker_model=settings.reranker_model,
            reranker_enabled=settings.reranker_enabled,
            chunk_size=settings.chunk_size,
            chunk_overlap=settings.chunk_overlap,
            default_semantic_k=settings.default_semantic_k,
            default_lexical_k=settings.default_lexical_k,
            default_top_k=settings.default_top_k,
            default_similarity_threshold=settings.default_similarity_threshold,
            ocr_enabled=settings.ocr_enabled,
        )

    def update_settings(self, upd: SettingsUpdate) -> SettingsResponse:
        model_changed = False
        if upd.embedding_model is not None and upd.embedding_model in MODEL_CATALOG:
            if upd.embedding_model != settings.embedding_model:
                settings.embedding_model = upd.embedding_model
                self.db.set_setting("embedding_model", upd.embedding_model)
                self.embedder.set_model(upd.embedding_model)
                self.vector_store.switch_model(upd.embedding_model, self.embedder.dimension)
                model_changed = True

        if upd.reranker_enabled is not None:
            settings.reranker_enabled = upd.reranker_enabled
            self.db.set_setting("reranker_enabled", str(upd.reranker_enabled).lower())

        if upd.chunk_size is not None:
            settings.chunk_size = upd.chunk_size
            self.db.set_setting("chunk_size", str(upd.chunk_size))

        if upd.chunk_overlap is not None:
            settings.chunk_overlap = min(upd.chunk_overlap, settings.chunk_size // 2)
            self.db.set_setting("chunk_overlap", str(settings.chunk_overlap))

        if upd.default_semantic_k is not None:
            settings.default_semantic_k = upd.default_semantic_k
            self.db.set_setting("default_semantic_k", str(upd.default_semantic_k))

        if upd.default_lexical_k is not None:
            settings.default_lexical_k = upd.default_lexical_k
            self.db.set_setting("default_lexical_k", str(upd.default_lexical_k))

        if upd.default_top_k is not None:
            settings.default_top_k = upd.default_top_k
            self.db.set_setting("default_top_k", str(upd.default_top_k))

        if upd.default_similarity_threshold is not None:
            settings.default_similarity_threshold = upd.default_similarity_threshold
            self.db.set_setting(
                "default_similarity_threshold", str(upd.default_similarity_threshold)
            )

        if upd.ocr_enabled is not None:
            settings.ocr_enabled = upd.ocr_enabled
            self.db.set_setting("ocr_enabled", str(upd.ocr_enabled).lower())

        # If model changed and vector index for new model is empty, reindex existing documents
        if model_changed and self.vector_store.count() == 0:
            docs = self.db.list_documents(status=DocumentStatus.INDEXED.value)
            for d in docs:
                self.reindex_document(d["id"], run_async=True)

        return self.get_settings()
