export type DocumentStatus = 'queued' | 'processing' | 'indexed' | 'failed';
export type RetrievalMode = 'hybrid' | 'semantic' | 'lexical';

export interface DocumentRecord {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  content_hash: string;
  collection: string;
  status: DocumentStatus;
  error_message?: string | null;
  page_count?: number | null;
  chunk_count: number;
  word_count: number;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface DocumentUploadItem {
  document_id?: string | null;
  filename: string;
  status: string;
  message: string;
  duplicate_of?: string | null;
}

export interface DocumentUploadResponse {
  uploaded: DocumentUploadItem[];
  total_files: number;
  accepted_files: number;
  skipped_files: number;
}

export interface DocumentChunk {
  vector_id: number;
  chunk_id: string;
  document_id: string;
  chunk_index: number;
  text: string;
  section_heading?: string | null;
  page_number?: number | null;
  char_start?: number | null;
  char_end?: number | null;
  word_count: number;
}

export interface DocumentDetailResponse {
  document: DocumentRecord;
  chunks: DocumentChunk[];
}

export interface ScoreBreakdown {
  final_score: number;
  semantic_score?: number | null;
  semantic_rank?: number | null;
  lexical_score?: number | null;
  lexical_rank?: number | null;
  rrf_score?: number | null;
  rerank_score?: number | null;
}

export interface SearchResultItem {
  rank: number;
  chunk_id: string;
  document_id: string;
  document_name: string;
  file_type: string;
  collection: string;
  text: string;
  highlighted_text: string;
  section_heading?: string | null;
  page_number?: number | null;
  char_start?: number | null;
  char_end?: number | null;
  matched_keywords: string[];
  retrieval_sources: string[];
  scores: ScoreBreakdown;
  explanation: string;
  context_before?: string | null;
  context_after?: string | null;
}

export interface SearchRequest {
  query: string;
  top_k: number;
  semantic_k: number;
  lexical_k: number;
  similarity_threshold: number;
  mode: RetrievalMode;
  use_reranker?: boolean;
  document_ids?: string[];
  file_types?: string[];
  collection?: string;
}

export interface SearchResponse {
  query: string;
  mode: RetrievalMode;
  reranker_used: boolean;
  total_results: number;
  latency_ms: number;
  score_note: string;
  results: SearchResultItem[];
}

export interface SearchHistoryItem {
  id: number;
  query: string;
  mode: string;
  result_count: number;
  latency_ms: number;
  created_at: string;
}

export interface BookmarkItem {
  id: number;
  chunk_id: string;
  document_id: string;
  document_name: string;
  file_type: string;
  text: string;
  page_number?: number | null;
  section_heading?: string | null;
  query: string;
  note: string;
  created_at: string;
}

export interface EmbeddingModelInfo {
  id: string;
  name: string;
  language: string;
  dimension: string;
  description: string;
}

export interface SettingsResponse {
  embedding_model: string;
  available_embedding_models: EmbeddingModelInfo[];
  reranker_model: string;
  reranker_enabled: boolean;
  chunk_size: number;
  chunk_overlap: number;
  default_semantic_k: number;
  default_lexical_k: number;
  default_top_k: number;
  default_similarity_threshold: number;
  ocr_enabled: boolean;
}

export interface AnalyticsResponse {
  total_documents: number;
  indexed_documents: number;
  failed_documents: number;
  processing_documents: number;
  total_chunks: number;
  total_words: number;
  total_searches: number;
  avg_search_latency_ms: number;
  embedding_model: string;
  embedding_dimension: number;
  reranker_enabled: boolean;
  vector_index_size: number;
  cached_embeddings_count: number;
  storage_bytes: number;
  file_type_breakdown: Record<string, number>;
  collection_breakdown: Record<string, number>;
  recent_searches: SearchHistoryItem[];
}

export interface HealthResponse {
  status: string;
  version: string;
  embedding_model: string;
  embedding_model_loaded: boolean;
  reranker_loaded: boolean;
  indexed_documents: number;
  indexed_chunks: number;
  ocr_available: boolean;
}
