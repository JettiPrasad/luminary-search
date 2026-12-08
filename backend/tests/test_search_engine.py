import io
import shutil
import sys
import tempfile
from pathlib import Path

import docx
import fitz
import openpyxl
import pytest
from fastapi.testclient import TestClient
from pptx import Presentation

# Ensure backend/ is on sys.path
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.chunking.chunker import IntelligentChunker
from app.core.config import settings
from app.core.service import SearchEngineService
from app.database.db import DatabaseManager
from app.ingestion.base import ExtractionError
from app.ingestion.registry import extractor_registry
from app.main import app
from app.models.schemas import RetrievalMode, SearchRequest
from app.preprocessing.cleaner import preprocess_document


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch):
    """Provide isolated data directories and DB for each test."""
    docs_dir = tmp_path / "documents"
    indexes_dir = tmp_path / "indexes"
    db_dir = tmp_path / "database"
    for d in (docs_dir, indexes_dir, db_dir):
        d.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(settings, "documents_dir", docs_dir)
    monkeypatch.setattr(settings, "indexes_dir", indexes_dir)
    monkeypatch.setattr(settings, "database_dir", db_dir)
    monkeypatch.setattr(settings, "chunk_size", 350)
    monkeypatch.setattr(settings, "chunk_overlap", 60)
    monkeypatch.setattr(settings, "reranker_enabled", False)

    db = DatabaseManager(db_dir / "test.db")
    svc = SearchEngineService(db=db)
    yield svc, tmp_path
    svc.shutdown()


def _make_pdf(path: Path, pages: list[str]) -> None:
    doc = fitz.open()
    for text in pages:
        page = doc.new_page()
        page.insert_text((72, 72), text)
    doc.save(str(path))
    doc.close()


def _make_docx(path: Path, heading: str, body: str) -> None:
    d = docx.Document()
    d.add_heading(heading, level=1)
    d.add_paragraph(body)
    d.save(str(path))


def _make_pptx(path: Path, title: str, body: str) -> None:
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = title
    slide.placeholders[1].text = body
    prs.save(str(path))


def _make_xlsx(path: Path, rows: list[list[str]]) -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Metrics"
    for r in rows:
        ws.append(r)
    wb.save(str(path))


def test_document_ingestion_all_formats(tmp_path: Path):
    pdf_path = tmp_path / "sample.pdf"
    _make_pdf(pdf_path, ["Page one discusses virtual memory and paging.", "Page two covers page tables."])
    pdf_res = extractor_registry.extract(pdf_path)
    assert pdf_res.page_count == 2
    assert pdf_res.segments[0].page_number == 1
    assert "virtual memory" in pdf_res.segments[0].text

    docx_path = tmp_path / "sample.docx"
    _make_docx(docx_path, "Neural Networks", "Backpropagation computes gradients through layers.")
    docx_res = extractor_registry.extract(docx_path)
    assert docx_res.segments[0].section_heading == "Neural Networks"
    assert "Backpropagation" in docx_res.segments[0].text

    pptx_path = tmp_path / "sample.pptx"
    _make_pptx(pptx_path, "CPU Scheduling", "Round-robin scheduling assigns fixed time quanta.")
    pptx_res = extractor_registry.extract(pptx_path)
    assert pptx_res.page_count == 1
    assert pptx_res.segments[0].section_heading == "CPU Scheduling"

    xlsx_path = tmp_path / "sample.xlsx"
    _make_xlsx(xlsx_path, [["Protocol", "Transport"], ["TCP", "Reliable stream"], ["UDP", "Unreliable datagram"]])
    xlsx_res = extractor_registry.extract(xlsx_path)
    assert "TCP" in xlsx_res.segments[0].text
    assert xlsx_res.segments[0].section_heading == "Sheet: Metrics"

    csv_path = tmp_path / "sample.csv"
    csv_path.write_text("Algorithm,Complexity\nQuickSort,O(n log n)\n", encoding="utf-8")
    csv_res = extractor_registry.extract(csv_path)
    assert "QuickSort" in csv_res.segments[0].text

    html_path = tmp_path / "sample.html"
    html_path.write_text("<html><head><title>DB</title></head><body><h1>Normalization</h1><p>Third normal form removes transitive dependencies.</p></body></html>", encoding="utf-8")
    html_res = extractor_registry.extract(html_path)
    assert html_res.segments[0].section_heading == "Normalization"
    assert "transitive dependencies" in html_res.segments[0].text

    md_path = tmp_path / "sample.md"
    md_path.write_text("# Overview\n\nSemantic search captures conceptual meaning.\n", encoding="utf-8")
    md_res = extractor_registry.extract(md_path)
    assert md_res.segments[0].section_heading == "Overview"


def test_empty_corrupted_and_unsupported_files(tmp_path: Path):
    empty_txt = tmp_path / "empty.txt"
    empty_txt.write_bytes(b"")
    with pytest.raises(ExtractionError):
        extractor_registry.extract(empty_txt)

    bad_pdf = tmp_path / "corrupt.pdf"
    bad_pdf.write_bytes(b"not a valid pdf file")
    with pytest.raises(ExtractionError):
        extractor_registry.extract(bad_pdf)

    unsupported = tmp_path / "image.png"
    unsupported.write_bytes(b"fake png")
    with pytest.raises(ExtractionError):
        extractor_registry.extract(unsupported)


def test_chunking_preserves_metadata_and_overlap(tmp_path: Path):
    md_path = tmp_path / "long.md"
    p1 = "First paragraph explains how operating systems manage memory using virtual address spaces. " * 4
    p2 = "Second paragraph details page replacement policies including LRU and clock algorithms. " * 4
    md_path.write_text(f"# Memory Management\n\n{p1}\n\n{p2}", encoding="utf-8")

    extracted = preprocess_document(extractor_registry.extract(md_path))
    chunker = IntelligentChunker(chunk_size=300, chunk_overlap=60)
    chunks = chunker.chunk_document("doc123", extracted)

    assert len(chunks) >= 2
    assert all(c.section_heading == "Memory Management" for c in chunks)
    assert all(c.document_id == "doc123" for c in chunks)
    assert all(c.char_end > c.char_start for c in chunks)


def test_hybrid_search_conceptual_and_lexical_and_persistence(isolated_env):
    svc, _ = isolated_env

    doc1 = (
        "# Machine Learning Basics\n\n"
        "Machine learning models learn patterns from historical datasets and use those patterns to make predictions.\n\n"
        "# Database Normalization\n\n"
        "Database normalization organizes relational tables to reduce redundancy and dependency anomalies."
    ).encode("utf-8")

    doc2 = (
        "# Networking Protocols\n\n"
        "TCP provides reliable ordered byte-stream delivery with congestion control, whereas UDP offers connectionless datagrams."
    ).encode("utf-8")

    r1 = svc.handle_upload("ml_and_db.md", doc1, collection="CS", run_async=False)
    r2 = svc.handle_upload("networking.md", doc2, collection="Networks", run_async=False)
    assert r1.status == "indexed"
    assert r2.status == "indexed"

    # Duplicate detection
    dup = svc.handle_upload("ml_copy.md", doc1, collection="CS", run_async=False)
    assert dup.status == "duplicate"

    # Conceptual query (different wording from passage)
    sem_res = svc.search_engine.search(
        SearchRequest(query="How do computers learn from previous information?", mode=RetrievalMode.HYBRID, top_k=3),
        record_history=True,
    )
    assert sem_res.total_results > 0
    assert "historical datasets" in sem_res.results[0].text
    assert sem_res.results[0].section_heading == "Machine Learning Basics"

    # Exact keyword query + metadata filter
    lex_res = svc.search_engine.search(
        SearchRequest(
            query="TCP UDP congestion control",
            mode=RetrievalMode.HYBRID,
            collection="Networks",
            top_k=3,
        ),
        record_history=False,
    )
    assert lex_res.total_results == 1
    assert lex_res.results[0].document_name == "networking.md"

    # Persistence across service restart
    db_path = svc.db.db_path
    svc.shutdown()
    svc2 = SearchEngineService(db=DatabaseManager(db_path))
    persisted_res = svc2.search_engine.search(
        SearchRequest(query="database redundancy", mode=RetrievalMode.HYBRID, top_k=2),
        record_history=False,
    )
    assert persisted_res.total_results > 0
    assert "normalization" in persisted_res.results[0].text.lower()

    # Delete document & verify removal
    assert svc2.delete_document(r2.document_id) is True
    after_del = svc2.search_engine.search(
        SearchRequest(query="TCP UDP", mode=RetrievalMode.HYBRID, collection="Networks", top_k=3),
        record_history=False,
    )
    assert after_del.total_results == 0
    svc2.shutdown()


def test_api_endpoints_integration(tmp_path: Path, monkeypatch):
    docs_dir = tmp_path / "documents"
    indexes_dir = tmp_path / "indexes"
    db_dir = tmp_path / "database"
    for d in (docs_dir, indexes_dir, db_dir):
        d.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(settings, "documents_dir", docs_dir)
    monkeypatch.setattr(settings, "indexes_dir", indexes_dir)
    monkeypatch.setattr(settings, "database_dir", db_dir)

    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        files = [("files", ("os_notes.txt", b"Operating systems manage memory via paging and segmentation.", "text/plain"))]
        up = client.post("/api/documents/upload", files=files, data={"collection": "OS"})
        assert up.status_code == 200
        doc_id = up.json()["uploaded"][0]["document_id"]

        # Wait briefly for background worker or check document detail
        import time
        for _ in range(30):
            d = client.get(f"/api/documents/{doc_id}").json()["document"]
            if d["status"] == "indexed":
                break
            time.sleep(0.2)
        assert d["status"] == "indexed"

        search = client.post("/api/search", json={"query": "how does an OS handle RAM?", "mode": "hybrid", "top_k": 5})
        assert search.status_code == 200
        body = search.json()
        assert body["total_results"] >= 1
        assert "memory" in body["results"][0]["text"].lower()

        analytics = client.get("/api/analytics")
        assert analytics.status_code == 200
        assert analytics.json()["indexed_documents"] >= 1
