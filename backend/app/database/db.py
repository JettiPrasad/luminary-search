import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Generator, List, Optional, Tuple

import numpy as np

from app.core.config import settings


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class DatabaseManager:
    """Thread-safe SQLite storage for documents, chunks, embedding cache, history, bookmarks, and settings."""

    def __init__(self, db_path: Optional[Path] = None) -> None:
        self.db_path = db_path or settings.database_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()

    @contextmanager
    def connection(self) -> Generator[sqlite3.Connection, None, None]:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False, timeout=30.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._lock, self.connection() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS documents (
                    id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    file_type TEXT NOT NULL,
                    file_size INTEGER NOT NULL,
                    content_hash TEXT NOT NULL,
                    collection TEXT NOT NULL DEFAULT 'General',
                    status TEXT NOT NULL,
                    error_message TEXT,
                    page_count INTEGER,
                    chunk_count INTEGER NOT NULL DEFAULT 0,
                    word_count INTEGER NOT NULL DEFAULT 0,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_documents_hash ON documents(content_hash);
                CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
                CREATE INDEX IF NOT EXISTS idx_documents_collection ON documents(collection);

                CREATE TABLE IF NOT EXISTS chunks (
                    vector_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    chunk_id TEXT UNIQUE NOT NULL,
                    document_id TEXT NOT NULL,
                    chunk_index INTEGER NOT NULL,
                    text TEXT NOT NULL,
                    section_heading TEXT,
                    page_number INTEGER,
                    char_start INTEGER,
                    char_end INTEGER,
                    word_count INTEGER NOT NULL DEFAULT 0,
                    text_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_chunks_document ON chunks(document_id);
                CREATE INDEX IF NOT EXISTS idx_chunks_chunk_id ON chunks(chunk_id);

                CREATE TABLE IF NOT EXISTS embedding_cache (
                    text_hash TEXT NOT NULL,
                    model_name TEXT NOT NULL,
                    dimension INTEGER NOT NULL,
                    vector BLOB NOT NULL,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (text_hash, model_name)
                );

                CREATE TABLE IF NOT EXISTS search_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    query TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    result_count INTEGER NOT NULL,
                    latency_ms REAL NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS bookmarks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    chunk_id TEXT NOT NULL,
                    document_id TEXT NOT NULL,
                    query TEXT NOT NULL DEFAULT '',
                    note TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    UNIQUE(chunk_id),
                    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )

    # --- Documents ---
    def insert_document(
        self,
        doc_id: str,
        filename: str,
        file_path: str,
        file_type: str,
        file_size: int,
        content_hash: str,
        collection: str = "General",
        status: str = "queued",
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        meta_json = json.dumps(metadata or {})
        with self._lock, self.connection() as conn:
            conn.execute(
                """
                INSERT INTO documents (
                    id, filename, file_path, file_type, file_size, content_hash,
                    collection, status, metadata_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    doc_id,
                    filename,
                    file_path,
                    file_type,
                    file_size,
                    content_hash,
                    collection,
                    status,
                    meta_json,
                    now,
                    now,
                ),
            )
        return self.get_document(doc_id)  # type: ignore[return-value]

    def update_document_status(
        self,
        doc_id: str,
        status: str,
        error_message: Optional[str] = None,
        page_count: Optional[int] = None,
        chunk_count: Optional[int] = None,
        word_count: Optional[int] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> None:
        now = utc_now_iso()
        with self._lock, self.connection() as conn:
            fields = ["status = ?", "updated_at = ?", "error_message = ?"]
            params: List[Any] = [status, now, error_message]
            if page_count is not None:
                fields.append("page_count = ?")
                params.append(page_count)
            if chunk_count is not None:
                fields.append("chunk_count = ?")
                params.append(chunk_count)
            if word_count is not None:
                fields.append("word_count = ?")
                params.append(word_count)
            if metadata is not None:
                fields.append("metadata_json = ?")
                params.append(json.dumps(metadata))
            params.append(doc_id)
            conn.execute(f"UPDATE documents SET {', '.join(fields)} WHERE id = ?", params)

    def get_document(self, doc_id: str) -> Optional[Dict[str, Any]]:
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
            return self._row_to_doc(row) if row else None

    def get_document_by_hash(self, content_hash: str) -> Optional[Dict[str, Any]]:
        with self.connection() as conn:
            row = conn.execute(
                "SELECT * FROM documents WHERE content_hash = ? LIMIT 1", (content_hash,)
            ).fetchone()
            return self._row_to_doc(row) if row else None

    def list_documents(
        self,
        collection: Optional[str] = None,
        file_type: Optional[str] = None,
        status: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        clauses: List[str] = []
        params: List[Any] = []
        if collection:
            clauses.append("collection = ?")
            params.append(collection)
        if file_type:
            clauses.append("file_type = ?")
            params.append(file_type)
        if status:
            clauses.append("status = ?")
            params.append(status)

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self.connection() as conn:
            rows = conn.execute(
                f"SELECT * FROM documents {where} ORDER BY created_at DESC", params
            ).fetchall()
            return [self._row_to_doc(r) for r in rows]

    def delete_document(self, doc_id: str) -> List[int]:
        with self._lock, self.connection() as conn:
            rows = conn.execute(
                "SELECT vector_id FROM chunks WHERE document_id = ?", (doc_id,)
            ).fetchall()
            vector_ids = [int(r["vector_id"]) for r in rows]
            conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
            return vector_ids

    @staticmethod
    def _row_to_doc(row: sqlite3.Row) -> Dict[str, Any]:
        d = dict(row)
        d["metadata"] = json.loads(d.pop("metadata_json", "{}") or "{}")
        return d

    # --- Chunks ---
    def insert_chunks(self, chunks: List[Dict[str, Any]]) -> List[int]:
        if not chunks:
            return []
        now = utc_now_iso()
        vector_ids: List[int] = []
        with self._lock, self.connection() as conn:
            for c in chunks:
                cur = conn.execute(
                    """
                    INSERT INTO chunks (
                        chunk_id, document_id, chunk_index, text, section_heading,
                        page_number, char_start, char_end, word_count, text_hash, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        c["chunk_id"],
                        c["document_id"],
                        c["chunk_index"],
                        c["text"],
                        c.get("section_heading"),
                        c.get("page_number"),
                        c.get("char_start"),
                        c.get("char_end"),
                        c.get("word_count", len(c["text"].split())),
                        c["text_hash"],
                        now,
                    ),
                )
                vector_ids.append(int(cur.lastrowid))
        return vector_ids

    def delete_chunks_for_document(self, doc_id: str) -> List[int]:
        with self._lock, self.connection() as conn:
            rows = conn.execute(
                "SELECT vector_id FROM chunks WHERE document_id = ?", (doc_id,)
            ).fetchall()
            vector_ids = [int(r["vector_id"]) for r in rows]
            conn.execute("DELETE FROM chunks WHERE document_id = ?", (doc_id,))
            return vector_ids

    def get_chunks_by_vector_ids(self, vector_ids: List[int]) -> Dict[int, Dict[str, Any]]:
        if not vector_ids:
            return {}
        placeholders = ",".join("?" for _ in vector_ids)
        with self.connection() as conn:
            rows = conn.execute(
                f"""
                SELECT c.*, d.filename AS document_name, d.file_type, d.collection
                FROM chunks c
                JOIN documents d ON c.document_id = d.id
                WHERE c.vector_id IN ({placeholders})
                """,
                vector_ids,
            ).fetchall()
            return {int(r["vector_id"]): dict(r) for r in rows}

    def get_document_chunks(self, doc_id: str) -> List[Dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                "SELECT * FROM chunks WHERE document_id = ? ORDER BY chunk_index ASC",
                (doc_id,),
            ).fetchall()
            return [dict(r) for r in rows]

    def get_neighbor_chunks(
        self, doc_id: str, chunk_index: int
    ) -> Tuple[Optional[str], Optional[str]]:
        with self.connection() as conn:
            prev_row = conn.execute(
                "SELECT text FROM chunks WHERE document_id = ? AND chunk_index = ?",
                (doc_id, chunk_index - 1),
            ).fetchone()
            next_row = conn.execute(
                "SELECT text FROM chunks WHERE document_id = ? AND chunk_index = ?",
                (doc_id, chunk_index + 1),
            ).fetchone()
            return (
                prev_row["text"] if prev_row else None,
                next_row["text"] if next_row else None,
            )

    def get_all_chunks_for_bm25(self) -> List[Dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                """
                SELECT c.vector_id, c.chunk_id, c.document_id, c.chunk_index, c.text,
                       c.section_heading, c.page_number, c.char_start, c.char_end,
                       d.filename AS document_name, d.file_type, d.collection
                FROM chunks c
                JOIN documents d ON c.document_id = d.id
                WHERE d.status = 'indexed'
                ORDER BY c.vector_id ASC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    # --- Embedding Cache ---
    def get_cached_embeddings(
        self, text_hashes: List[str], model_name: str
    ) -> Dict[str, np.ndarray]:
        if not text_hashes:
            return {}
        unique_hashes = list(set(text_hashes))
        result: Dict[str, np.ndarray] = {}
        # Chunk SQLite IN queries to stay under parameter limit
        batch_size = 500
        with self.connection() as conn:
            for i in range(0, len(unique_hashes), batch_size):
                batch = unique_hashes[i : i + batch_size]
                placeholders = ",".join("?" for _ in batch)
                rows = conn.execute(
                    f"""
                    SELECT text_hash, dimension, vector
                    FROM embedding_cache
                    WHERE model_name = ? AND text_hash IN ({placeholders})
                    """,
                    [model_name, *batch],
                ).fetchall()
                for r in rows:
                    vec = np.frombuffer(r["vector"], dtype=np.float32).copy()
                    if vec.shape[0] == r["dimension"]:
                        result[r["text_hash"]] = vec
        return result

    def save_cached_embeddings(
        self, items: List[Tuple[str, np.ndarray]], model_name: str
    ) -> None:
        if not items:
            return
        now = utc_now_iso()
        with self._lock, self.connection() as conn:
            conn.executemany(
                """
                INSERT OR REPLACE INTO embedding_cache (text_hash, model_name, dimension, vector, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                [
                    (
                        text_hash,
                        model_name,
                        int(vec.shape[0]),
                        vec.astype(np.float32).tobytes(),
                        now,
                    )
                    for text_hash, vec in items
                ],
            )

    def count_cached_embeddings(self) -> int:
        with self.connection() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM embedding_cache").fetchone()
            return int(row["cnt"]) if row else 0

    # --- Search History ---
    def add_search_history(
        self, query: str, mode: str, result_count: int, latency_ms: float
    ) -> None:
        now = utc_now_iso()
        with self._lock, self.connection() as conn:
            conn.execute(
                """
                INSERT INTO search_history (query, mode, result_count, latency_ms, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (query, mode, result_count, latency_ms, now),
            )

    def get_search_history(self, limit: int = 25) -> List[Dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                "SELECT * FROM search_history ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def clear_search_history(self) -> None:
        with self._lock, self.connection() as conn:
            conn.execute("DELETE FROM search_history")

    def get_search_suggestions(self, prefix: str = "", limit: int = 8) -> List[str]:
        with self.connection() as conn:
            if prefix.strip():
                rows = conn.execute(
                    """
                    SELECT query, COUNT(*) AS freq, MAX(id) AS latest
                    FROM search_history
                    WHERE LOWER(query) LIKE ?
                    GROUP BY LOWER(query)
                    ORDER BY freq DESC, latest DESC
                    LIMIT ?
                    """,
                    (f"%{prefix.strip().lower()}%", limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT query, COUNT(*) AS freq, MAX(id) AS latest
                    FROM search_history
                    GROUP BY LOWER(query)
                    ORDER BY freq DESC, latest DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            return [r["query"] for r in rows]

    # --- Bookmarks ---
    def add_bookmark(
        self, chunk_id: str, document_id: str, query: str = "", note: str = ""
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        with self._lock, self.connection() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO bookmarks (chunk_id, document_id, query, note, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (chunk_id, document_id, query, note, now),
            )
            row = conn.execute(
                """
                SELECT b.*, c.text, c.page_number, c.section_heading,
                       d.filename AS document_name, d.file_type
                FROM bookmarks b
                JOIN chunks c ON b.chunk_id = c.chunk_id
                JOIN documents d ON b.document_id = d.id
                WHERE b.chunk_id = ?
                """,
                (chunk_id,),
            ).fetchone()
            return dict(row)

    def list_bookmarks(self) -> List[Dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                """
                SELECT b.*, c.text, c.page_number, c.section_heading,
                       d.filename AS document_name, d.file_type
                FROM bookmarks b
                JOIN chunks c ON b.chunk_id = c.chunk_id
                JOIN documents d ON b.document_id = d.id
                ORDER BY b.id DESC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def delete_bookmark(self, bookmark_id: int) -> bool:
        with self._lock, self.connection() as conn:
            cur = conn.execute("DELETE FROM bookmarks WHERE id = ?", (bookmark_id,))
            return cur.rowcount > 0

    # --- Settings ---
    def get_setting(self, key: str, default: Optional[str] = None) -> Optional[str]:
        with self.connection() as conn:
            row = conn.execute(
                "SELECT value FROM app_settings WHERE key = ?", (key,)
            ).fetchone()
            return row["value"] if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self._lock, self.connection() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)",
                (key, value),
            )

    def get_all_settings(self) -> Dict[str, str]:
        with self.connection() as conn:
            rows = conn.execute("SELECT key, value FROM app_settings").fetchall()
            return {r["key"]: r["value"] for r in rows}

    # --- Analytics ---
    def get_analytics_summary(self) -> Dict[str, Any]:
        with self.connection() as conn:
            doc_stats = conn.execute(
                """
                SELECT
                    COUNT(*) AS total_documents,
                    SUM(CASE WHEN status = 'indexed' THEN 1 ELSE 0 END) AS indexed_documents,
                    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_documents,
                    SUM(CASE WHEN status IN ('queued', 'processing') THEN 1 ELSE 0 END) AS processing_documents,
                    COALESCE(SUM(chunk_count), 0) AS total_chunks,
                    COALESCE(SUM(word_count), 0) AS total_words,
                    COALESCE(SUM(file_size), 0) AS storage_bytes
                FROM documents
                """
            ).fetchone()
            search_stats = conn.execute(
                """
                SELECT
                    COUNT(*) AS total_searches,
                    COALESCE(AVG(latency_ms), 0.0) AS avg_latency_ms
                FROM search_history
                """
            ).fetchone()
            ft_rows = conn.execute(
                "SELECT file_type, COUNT(*) AS cnt FROM documents GROUP BY file_type"
            ).fetchall()
            col_rows = conn.execute(
                "SELECT collection, COUNT(*) AS cnt FROM documents GROUP BY collection"
            ).fetchall()

            return {
                "total_documents": int(doc_stats["total_documents"] or 0),
                "indexed_documents": int(doc_stats["indexed_documents"] or 0),
                "failed_documents": int(doc_stats["failed_documents"] or 0),
                "processing_documents": int(doc_stats["processing_documents"] or 0),
                "total_chunks": int(doc_stats["total_chunks"] or 0),
                "total_words": int(doc_stats["total_words"] or 0),
                "storage_bytes": int(doc_stats["storage_bytes"] or 0),
                "total_searches": int(search_stats["total_searches"] or 0),
                "avg_search_latency_ms": round(float(search_stats["avg_latency_ms"] or 0.0), 2),
                "file_type_breakdown": {r["file_type"]: int(r["cnt"]) for r in ft_rows},
                "collection_breakdown": {r["collection"]: int(r["cnt"]) for r in col_rows},
            }
