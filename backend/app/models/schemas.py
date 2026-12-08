from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class DocumentStatus(str, Enum):
    QUEUED = "queued"
    PROCESSING = "processing"
    INDEXED = "indexed"
    FAILED = "failed"


class RetrievalMode(str, Enum):
    HYBRID = "hybrid"
    SEMANTIC = "semantic"
    LEXICAL = "lexical"


class DocumentRecord(BaseModel):
    id: str
    filename: str
    file_type: str
    file_size: int
    content_hash: str
    collection: str = "General"
    status: DocumentStatus
    error_message: Optional[str] = None
    page_count: Optional[int] = None
    chunk_count: int = 0
    word_count: int = 0
    metadata: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class DocumentUploadItem(BaseModel):
    document_id: Optional[str] = None
    filename: str
    status: str
    message: str
    duplicate_of: Optional[str] = None


class DocumentUploadResponse(BaseModel):
    uploaded: List[DocumentUploadItem]
    total_files: int
    accepted_files: int
    skipped_files: int


class DocumentDetailResponse(BaseModel):
    document: DocumentRecord
    chunks: List[Dict[str, Any]] = Field(default_factory=list)


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=10, ge=1, le=50)
    semantic_k: int = Field(default=25, ge=1, le=100)
    lexical_k: int = Field(default=25, ge=1, le=100)
    similarity_threshold: float = Field(default=0.0, ge=0.0, le=1.0)
    mode: RetrievalMode = RetrievalMode.HYBRID
    use_reranker: Optional[bool] = None
    document_ids: Optional[List[str]] = None
    file_types: Optional[List[str]] = None
    collection: Optional[str] = None


class ScoreBreakdown(BaseModel):
    final_score: float
    semantic_score: Optional[float] = None
    semantic_rank: Optional[int] = None
    lexical_score: Optional[float] = None
    lexical_rank: Optional[int] = None
    rrf_score: Optional[float] = None
    rerank_score: Optional[float] = None


class SearchResultItem(BaseModel):
    rank: int
    chunk_id: str
    document_id: str
    document_name: str
    file_type: str
    collection: str
    text: str
    highlighted_text: str
    section_heading: Optional[str] = None
    page_number: Optional[int] = None
    char_start: Optional[int] = None
    char_end: Optional[int] = None
    matched_keywords: List[str] = Field(default_factory=list)
    retrieval_sources: List[str] = Field(default_factory=list)
    scores: ScoreBreakdown
    explanation: str
    context_before: Optional[str] = None
    context_after: Optional[str] = None


class SearchResponse(BaseModel):
    query: str
    mode: RetrievalMode
    reranker_used: bool
    total_results: int
    latency_ms: float
    score_note: str = (
        "Relevance scores are ranking indicators derived from vector similarity, "
        "BM25 lexical matching, and Reciprocal Rank Fusion — not probabilities of factual correctness."
    )
    results: List[SearchResultItem]


class SearchHistoryItem(BaseModel):
    id: int
    query: str
    mode: str
    result_count: int
    latency_ms: float
    created_at: datetime


class BookmarkCreate(BaseModel):
    chunk_id: str
    document_id: str
    query: str = ""
    note: str = ""


class BookmarkItem(BaseModel):
    id: int
    chunk_id: str
    document_id: str
    document_name: str
    file_type: str
    text: str
    page_number: Optional[int] = None
    section_heading: Optional[str] = None
    query: str
    note: str
    created_at: datetime


class SettingsUpdate(BaseModel):
    embedding_model: Optional[str] = None
    reranker_enabled: Optional[bool] = None
    chunk_size: Optional[int] = Field(default=None, ge=200, le=2500)
    chunk_overlap: Optional[int] = Field(default=None, ge=0, le=500)
    default_semantic_k: Optional[int] = Field(default=None, ge=5, le=100)
    default_lexical_k: Optional[int] = Field(default=None, ge=5, le=100)
    default_top_k: Optional[int] = Field(default=None, ge=1, le=50)
    default_similarity_threshold: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    ocr_enabled: Optional[bool] = None


class SettingsResponse(BaseModel):
    embedding_model: str
    available_embedding_models: List[Dict[str, str]]
    reranker_model: str
    reranker_enabled: bool
    chunk_size: int
    chunk_overlap: int
    default_semantic_k: int
    default_lexical_k: int
    default_top_k: int
    default_similarity_threshold: float
    ocr_enabled: bool


class AnalyticsResponse(BaseModel):
    total_documents: int
    indexed_documents: int
    failed_documents: int
    processing_documents: int
    total_chunks: int
    total_words: int
    total_searches: int
    avg_search_latency_ms: float
    embedding_model: str
    embedding_dimension: int
    reranker_enabled: bool
    vector_index_size: int
    cached_embeddings_count: int
    storage_bytes: int
    file_type_breakdown: Dict[str, int]
    collection_breakdown: Dict[str, int]
    recent_searches: List[SearchHistoryItem]


class HealthResponse(BaseModel):
    status: str
    version: str
    embedding_model: str
    embedding_model_loaded: bool
    reranker_loaded: bool
    indexed_documents: int
    indexed_chunks: int
    ocr_available: bool
