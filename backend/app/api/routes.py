from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

from app.core.config import settings
from app.core.service import SearchEngineService
from app.ingestion.extractors import is_ocr_available
from app.models.schemas import (
    AnalyticsResponse,
    BookmarkCreate,
    BookmarkItem,
    DocumentDetailResponse,
    DocumentRecord,
    DocumentUploadItem,
    DocumentUploadResponse,
    HealthResponse,
    SearchHistoryItem,
    SearchRequest,
    SearchResponse,
    SettingsResponse,
    SettingsUpdate,
)

router = APIRouter(prefix="/api", tags=["Semantic Search API"])


def get_service(request: Request) -> SearchEngineService:
    return request.app.state.service


@router.get("/health", response_model=HealthResponse)
def health_check(svc: SearchEngineService = Depends(get_service)):
    summary = svc.db.get_analytics_summary()
    return HealthResponse(
        status="ok",
        version=settings.app_version,
        embedding_model=svc.embedder.model_name,
        embedding_model_loaded=svc.embedder.is_loaded,
        reranker_loaded=svc.reranker.is_loaded,
        indexed_documents=summary["indexed_documents"],
        indexed_chunks=summary["total_chunks"],
        ocr_available=is_ocr_available(),
    )


@router.post("/documents/upload", response_model=DocumentUploadResponse)
async def upload_documents(
    files: List[UploadFile] = File(...),
    collection: str = Form(default="General"),
    svc: SearchEngineService = Depends(get_service),
):
    if not files:
        raise HTTPException(status_code=400, detail="No files provided.")

    items: List[DocumentUploadItem] = []
    accepted = 0
    skipped = 0

    for f in files:
        content = await f.read()
        item = svc.handle_upload(
            filename=f.filename or "untitled",
            content=content,
            collection=collection,
            run_async=True,
        )
        items.append(item)
        if item.status in ("queued", "indexed"):
            accepted += 1
        else:
            skipped += 1

    return DocumentUploadResponse(
        uploaded=items,
        total_files=len(files),
        accepted_files=accepted,
        skipped_files=skipped,
    )


@router.get("/documents", response_model=List[DocumentRecord])
def list_documents(
    collection: Optional[str] = None,
    file_type: Optional[str] = None,
    status: Optional[str] = None,
    svc: SearchEngineService = Depends(get_service),
):
    docs = svc.db.list_documents(collection=collection, file_type=file_type, status=status)
    return [DocumentRecord(**d) for d in docs]


@router.get("/documents/{document_id}", response_model=DocumentDetailResponse)
def get_document_detail(
    document_id: str,
    svc: SearchEngineService = Depends(get_service),
):
    doc = svc.db.get_document(document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    chunks = svc.db.get_document_chunks(document_id)
    return DocumentDetailResponse(document=DocumentRecord(**doc), chunks=chunks)


@router.get("/documents/{document_id}/file")
def open_document_file(
    document_id: str,
    svc: SearchEngineService = Depends(get_service),
):
    doc = svc.db.get_document(document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    file_path = Path(doc["file_path"]).resolve()
    if settings.documents_dir.resolve() not in file_path.parents or not file_path.exists():
        raise HTTPException(status_code=404, detail="Document file not available.")
    return FileResponse(
        path=str(file_path),
        filename=doc["filename"],
        content_disposition_type="inline",
    )


@router.delete("/documents/{document_id}")
def delete_document(
    document_id: str,
    svc: SearchEngineService = Depends(get_service),
):
    deleted = svc.delete_document(document_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"status": "deleted", "document_id": document_id}


@router.post("/documents/{document_id}/reindex")
def reindex_document(
    document_id: str,
    svc: SearchEngineService = Depends(get_service),
):
    ok = svc.reindex_document(document_id, run_async=True)
    if not ok:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"status": "queued", "document_id": document_id}


@router.post("/search", response_model=SearchResponse)
def search_documents(
    req: SearchRequest,
    svc: SearchEngineService = Depends(get_service),
):
    return svc.search_engine.search(req, record_history=True)


@router.get("/search/history", response_model=List[SearchHistoryItem])
def get_search_history(
    limit: int = 25,
    svc: SearchEngineService = Depends(get_service),
):
    rows = svc.db.get_search_history(limit=min(max(limit, 1), 100))
    return [SearchHistoryItem(**r) for r in rows]


@router.delete("/search/history")
def clear_search_history(svc: SearchEngineService = Depends(get_service)):
    svc.db.clear_search_history()
    return {"status": "cleared"}


@router.get("/search/suggestions", response_model=List[str])
def get_search_suggestions(
    q: str = "",
    limit: int = 8,
    svc: SearchEngineService = Depends(get_service),
):
    return svc.db.get_search_suggestions(prefix=q, limit=min(max(limit, 1), 20))


@router.get("/bookmarks", response_model=List[BookmarkItem])
def list_bookmarks(svc: SearchEngineService = Depends(get_service)):
    return [BookmarkItem(**b) for b in svc.db.list_bookmarks()]


@router.post("/bookmarks", response_model=BookmarkItem)
def create_bookmark(
    payload: BookmarkCreate,
    svc: SearchEngineService = Depends(get_service),
):
    doc = svc.db.get_document(payload.document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    try:
        bm = svc.db.add_bookmark(
            chunk_id=payload.chunk_id,
            document_id=payload.document_id,
            query=payload.query,
            note=payload.note,
        )
        return BookmarkItem(**bm)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not bookmark passage: {exc}") from exc


@router.delete("/bookmarks/{bookmark_id}")
def remove_bookmark(
    bookmark_id: int,
    svc: SearchEngineService = Depends(get_service),
):
    if not svc.db.delete_bookmark(bookmark_id):
        raise HTTPException(status_code=404, detail="Bookmark not found.")
    return {"status": "deleted", "id": bookmark_id}


@router.get("/analytics", response_model=AnalyticsResponse)
def get_analytics(svc: SearchEngineService = Depends(get_service)):
    summary = svc.db.get_analytics_summary()
    recent = [SearchHistoryItem(**r) for r in svc.db.get_search_history(limit=10)]
    return AnalyticsResponse(
        **summary,
        embedding_model=svc.embedder.model_name,
        embedding_dimension=svc.embedder.dimension,
        reranker_enabled=settings.reranker_enabled,
        vector_index_size=svc.vector_store.count(),
        cached_embeddings_count=svc.db.count_cached_embeddings(),
        recent_searches=recent,
    )


@router.get("/settings", response_model=SettingsResponse)
def get_settings(svc: SearchEngineService = Depends(get_service)):
    return svc.get_settings()


@router.post("/settings", response_model=SettingsResponse)
def update_settings(
    payload: SettingsUpdate,
    svc: SearchEngineService = Depends(get_service),
):
    return svc.update_settings(payload)
