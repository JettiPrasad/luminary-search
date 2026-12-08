import re
import time
from typing import Dict, List, Optional, Tuple

from app.core.config import settings
from app.database.db import DatabaseManager
from app.embeddings.engine import EmbeddingEngine
from app.models.schemas import (
    RetrievalMode,
    ScoreBreakdown,
    SearchRequest,
    SearchResponse,
    SearchResultItem,
)
from app.reranking.reranker import CrossEncoderReranker
from app.retrieval.bm25_index import BM25Index, tokenize
from app.retrieval.vector_store import FAISSVectorStore


def _extract_matched_keywords(query: str, text: str) -> List[str]:
    q_tokens = tokenize(query, remove_stopwords=True)
    text_lower = text.lower()
    matched: List[str] = []
    seen = set()
    for tok in q_tokens:
        if tok in seen:
            continue
        if re.search(rf"\b{re.escape(tok)}\b", text_lower):
            matched.append(tok)
            seen.add(tok)
    return matched


def _highlight_text(text: str, keywords: List[str]) -> str:
    if not keywords:
        return text
    pattern = re.compile(
        r"\b(" + "|".join(re.escape(k) for k in sorted(keywords, key=len, reverse=True)) + r")\b",
        re.IGNORECASE,
    )
    return pattern.sub(r"<mark>\1</mark>", text)


class HybridSearchEngine:
    """Combines Dense Vector Search (FAISS), BM25 Lexical Search, RRF, and optional Cross-Encoder reranking."""

    def __init__(
        self,
        db: DatabaseManager,
        embedder: EmbeddingEngine,
        vector_store: FAISSVectorStore,
        bm25_index: BM25Index,
        reranker: CrossEncoderReranker,
    ) -> None:
        self.db = db
        self.embedder = embedder
        self.vector_store = vector_store
        self.bm25_index = bm25_index
        self.reranker = reranker

    def search(self, req: SearchRequest, record_history: bool = True) -> SearchResponse:
        t0 = time.perf_counter()

        allowed_ids = self.bm25_index.get_allowed_vector_ids(
            document_ids=req.document_ids,
            file_types=req.file_types,
            collection=req.collection,
        )

        sem_results: List[Tuple[int, float]] = []
        lex_results: List[Tuple[int, float]] = []

        if req.mode in (RetrievalMode.HYBRID, RetrievalMode.SEMANTIC):
            q_vec = self.embedder.embed_query(req.query)
            k_sem = req.semantic_k if req.mode == RetrievalMode.HYBRID else req.top_k
            sem_results = self.vector_store.search(
                q_vec, top_k=k_sem, allowed_vector_ids=allowed_ids
            )
            if req.similarity_threshold > 0.0:
                sem_results = [
                    (vid, sc) for vid, sc in sem_results if sc >= req.similarity_threshold
                ]

        if req.mode in (RetrievalMode.HYBRID, RetrievalMode.LEXICAL):
            k_lex = req.lexical_k if req.mode == RetrievalMode.HYBRID else req.top_k
            lex_results = self.bm25_index.search(
                req.query, top_k=k_lex, allowed_vector_ids=allowed_ids
            )

        sem_map: Dict[int, Tuple[int, float]] = {
            vid: (rank + 1, score) for rank, (vid, score) in enumerate(sem_results)
        }
        lex_map: Dict[int, Tuple[int, float]] = {
            vid: (rank + 1, score) for rank, (vid, score) in enumerate(lex_results)
        }

        all_vids = list(dict.fromkeys([vid for vid, _ in sem_results] + [vid for vid, _ in lex_results]))

        if not all_vids:
            latency_ms = round((time.perf_counter() - t0) * 1000, 2)
            if record_history:
                self.db.add_search_history(req.query, req.mode.value, 0, latency_ms)
            return SearchResponse(
                query=req.query,
                mode=req.mode,
                reranker_used=False,
                total_results=0,
                latency_ms=latency_ms,
                results=[],
            )

        # Compute base fusion / ranking scores
        rrf_k = settings.rrf_k
        candidates: List[Tuple[int, float, Optional[float]]] = []
        for vid in all_vids:
            if req.mode == RetrievalMode.SEMANTIC:
                final_sc = sem_map[vid][1]
                rrf_sc = None
            elif req.mode == RetrievalMode.LEXICAL:
                final_sc = lex_map[vid][1]
                rrf_sc = None
            else:
                rrf_sc = 0.0
                if vid in sem_map:
                    rrf_sc += 1.0 / (rrf_k + sem_map[vid][0])
                if vid in lex_map:
                    rrf_sc += 1.0 / (rrf_k + lex_map[vid][0])
                final_sc = rrf_sc
            candidates.append((vid, final_sc, rrf_sc))

        candidates.sort(key=lambda x: x[1], reverse=True)

        use_reranker = (
            req.use_reranker if req.use_reranker is not None else settings.reranker_enabled
        )
        reranker_pool_size = max(req.top_k * 2, 15)
        shortlisted = candidates[:reranker_pool_size] if use_reranker else candidates[: req.top_k]

        chunk_map = self.db.get_chunks_by_vector_ids([vid for vid, _, _ in shortlisted])

        rerank_scores: Dict[int, float] = {}
        if use_reranker and shortlisted:
            valid_items = [
                (vid, chunk_map[vid]["text"]) for vid, _, _ in shortlisted if vid in chunk_map
            ]
            if valid_items:
                reranked = self.reranker.rerank(req.query, [txt for _, txt in valid_items])
                reordered: List[Tuple[int, float, Optional[float]]] = []
                rrf_lookup = {vid: rrf_sc for vid, _, rrf_sc in shortlisted}
                for orig_idx, r_score in reranked:
                    vid = valid_items[orig_idx][0]
                    rerank_scores[vid] = r_score
                    reordered.append((vid, r_score, rrf_lookup.get(vid)))
                shortlisted = reordered[: req.top_k]
        else:
            shortlisted = shortlisted[: req.top_k]

        results: List[SearchResultItem] = []
        for rank_idx, (vid, final_sc, rrf_sc) in enumerate(shortlisted, start=1):
            chunk = chunk_map.get(vid)
            if not chunk:
                continue

            sem_info = sem_map.get(vid)
            lex_info = lex_map.get(vid)
            sources: List[str] = []
            if sem_info:
                sources.append("semantic")
            if lex_info:
                sources.append("lexical")
            if vid in rerank_scores:
                sources.append("reranker")

            matched_kw = _extract_matched_keywords(req.query, chunk["text"])
            highlighted = _highlight_text(chunk["text"], matched_kw)
            ctx_before, ctx_after = self.db.get_neighbor_chunks(
                chunk["document_id"], int(chunk["chunk_index"])
            )

            # Build concise explanation
            exp_parts: List[str] = []
            if sem_info:
                exp_parts.append(f"semantic similarity {sem_info[1]:.3f} (#{sem_info[0]})")
            if lex_info:
                kw_str = ", ".join(matched_kw[:5]) if matched_kw else "term overlap"
                exp_parts.append(f"BM25 lexical {lex_info[1]:.2f} (#{lex_info[0]}: {kw_str})")
            if vid in rerank_scores:
                exp_parts.append(f"cross-encoder rerank {rerank_scores[vid]:.3f}")
            explanation = "Ranked via " + " + ".join(exp_parts) + "."

            results.append(
                SearchResultItem(
                    rank=rank_idx,
                    chunk_id=chunk["chunk_id"],
                    document_id=chunk["document_id"],
                    document_name=chunk["document_name"],
                    file_type=chunk["file_type"],
                    collection=chunk["collection"],
                    text=chunk["text"],
                    highlighted_text=highlighted,
                    section_heading=chunk.get("section_heading"),
                    page_number=chunk.get("page_number"),
                    char_start=chunk.get("char_start"),
                    char_end=chunk.get("char_end"),
                    matched_keywords=matched_kw,
                    retrieval_sources=sources,
                    scores=ScoreBreakdown(
                        final_score=round(float(final_sc), 5),
                        semantic_score=round(sem_info[1], 4) if sem_info else None,
                        semantic_rank=sem_info[0] if sem_info else None,
                        lexical_score=round(lex_info[1], 4) if lex_info else None,
                        lexical_rank=lex_info[0] if lex_info else None,
                        rrf_score=round(rrf_sc, 5) if rrf_sc is not None else None,
                        rerank_score=round(rerank_scores[vid], 4) if vid in rerank_scores else None,
                    ),
                    explanation=explanation,
                    context_before=ctx_before,
                    context_after=ctx_after,
                )
            )

        latency_ms = round((time.perf_counter() - t0) * 1000, 2)
        if record_history:
            self.db.add_search_history(req.query, req.mode.value, len(results), latency_ms)

        return SearchResponse(
            query=req.query,
            mode=req.mode,
            reranker_used=bool(use_reranker and rerank_scores),
            total_results=len(results),
            latency_ms=latency_ms,
            results=results,
        )
