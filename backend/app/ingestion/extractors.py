import csv
import io
import logging
import re
import shutil
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import docx
import fitz  # PyMuPDF
import openpyxl
from bs4 import BeautifulSoup
from pptx import Presentation

from app.core.config import settings
from app.ingestion.base import BaseExtractor, ExtractedDocument, ExtractedSegment, ExtractionError

logger = logging.getLogger(__name__)


def is_ocr_available() -> bool:
    if not settings.ocr_enabled:
        return False
    return shutil.which("tesseract") is not None


def _read_text_with_fallback(file_path: Path) -> str:
    raw = file_path.read_bytes()
    if not raw.strip():
        raise ExtractionError("File is empty.")
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


class PDFExtractor(BaseExtractor):
    supported_extensions = (".pdf",)

    def extract(self, file_path: Path) -> ExtractedDocument:
        try:
            doc = fitz.open(str(file_path))
        except Exception as exc:
            raise ExtractionError(f"Failed to open PDF: {exc}") from exc

        if doc.is_encrypted:
            try:
                if not doc.authenticate(""):
                    raise ExtractionError("PDF is password-protected.")
            except Exception as exc:
                raise ExtractionError("PDF is password-protected.") from exc

        segments: List[ExtractedSegment] = []
        warnings: List[str] = []
        ocr_ready = is_ocr_available()
        page_count = len(doc)
        meta: Dict[str, Any] = {}
        if doc.metadata:
            for k in ("title", "author", "subject", "creator"):
                if doc.metadata.get(k):
                    meta[k] = str(doc.metadata[k]).strip()

        try:
            for idx in range(page_count):
                page = doc[idx]
                page_num = idx + 1
                text = page.get_text("text") or ""

                # Optional OCR fallback for scanned pages
                if len(text.strip()) < 20 and settings.ocr_enabled:
                    if ocr_ready:
                        try:
                            import pytesseract
                            from PIL import Image

                            pix = page.get_pixmap(dpi=200)
                            img = Image.open(io.BytesIO(pix.tobytes("png")))
                            ocr_text = pytesseract.image_to_string(img)
                            if ocr_text.strip():
                                text = ocr_text
                        except Exception as ocr_exc:
                            warnings.append(f"OCR failed on page {page_num}: {ocr_exc}")
                    else:
                        if "OCR skipped" not in " ".join(warnings):
                            warnings.append(
                                "OCR skipped for image-only PDF page(s): Tesseract binary not found."
                            )

                if text.strip():
                    segments.append(
                        ExtractedSegment(
                            text=text,
                            page_number=page_num,
                            section_heading=None,
                        )
                    )
        finally:
            doc.close()

        if not segments:
            raise ExtractionError("No extractable text found in PDF.")

        return ExtractedDocument(
            segments=segments,
            page_count=page_count,
            metadata=meta,
            warnings=warnings,
        )


class DocxExtractor(BaseExtractor):
    supported_extensions = (".docx",)

    def extract(self, file_path: Path) -> ExtractedDocument:
        try:
            doc = docx.Document(str(file_path))
        except Exception as exc:
            raise ExtractionError(f"Failed to open DOCX: {exc}") from exc

        meta: Dict[str, Any] = {}
        cp = doc.core_properties
        if cp.title:
            meta["title"] = cp.title
        if cp.author:
            meta["author"] = cp.author

        segments: List[ExtractedSegment] = []
        current_heading: Optional[str] = None
        buffer: List[str] = []

        def flush() -> None:
            if buffer:
                segments.append(
                    ExtractedSegment(
                        text="\n\n".join(buffer),
                        page_number=None,
                        section_heading=current_heading,
                    )
                )
                buffer.clear()

        for para in doc.paragraphs:
            txt = para.text.strip()
            if not txt:
                continue
            style_name = (para.style.name or "").lower() if para.style else ""
            if "heading" in style_name or style_name == "title":
                flush()
                current_heading = txt
            else:
                buffer.append(txt)

        flush()

        # Also extract table contents
        for t_idx, table in enumerate(doc.tables, start=1):
            rows_text: List[str] = []
            for row in table.rows:
                cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                if any(cells):
                    rows_text.append(" | ".join(cells))
            if rows_text:
                segments.append(
                    ExtractedSegment(
                        text="\n".join(rows_text),
                        page_number=None,
                        section_heading=current_heading or f"Table {t_idx}",
                    )
                )

        if not segments:
            raise ExtractionError("No extractable text found in DOCX.")

        return ExtractedDocument(segments=segments, page_count=None, metadata=meta)


class DocExtractor(BaseExtractor):
    supported_extensions = (".doc",)

    def extract(self, file_path: Path) -> ExtractedDocument:
        raw = file_path.read_bytes()
        if not raw.strip():
            raise ExtractionError("DOC file is empty.")

        # Try extracting UTF-16LE or ASCII printable runs from legacy binary .doc
        utf16_matches = re.findall(rb"(?:[\x20-\x7e]\x00){8,}", raw)
        parts: List[str] = []
        for m in utf16_matches:
            try:
                s = m.decode("utf-16-le").strip()
                if s and not s.startswith(("Microsoft", "Normal.dot", "Root Entry")):
                    parts.append(s)
            except UnicodeDecodeError:
                pass

        if not parts:
            ascii_matches = re.findall(rb"[\x20-\x7e\r\n\t]{20,}", raw)
            for m in ascii_matches:
                s = m.decode("ascii", errors="ignore").strip()
                if s:
                    parts.append(s)

        text = "\n\n".join(parts).strip()
        if len(text) < 20:
            raise ExtractionError(
                "Could not extract readable text from legacy .doc binary. "
                "Please convert to .docx or .pdf for full fidelity."
            )

        return ExtractedDocument(
            segments=[ExtractedSegment(text=text)],
            warnings=["Legacy .doc extracted via binary text recovery; convert to .docx for best structure."],
        )


class TextExtractor(BaseExtractor):
    supported_extensions = (".txt", ".md", ".markdown")

    def extract(self, file_path: Path) -> ExtractedDocument:
        text = _read_text_with_fallback(file_path)
        is_md = file_path.suffix.lower() in (".md", ".markdown")

        if not is_md:
            return ExtractedDocument(segments=[ExtractedSegment(text=text)])

        # Markdown: split by headings while preserving section_heading
        segments: List[ExtractedSegment] = []
        current_heading: Optional[str] = None
        buffer: List[str] = []

        for line in text.splitlines():
            m = re.match(r"^(#{1,4})\s+(.+?)\s*#*$", line)
            if m:
                if buffer and "\n".join(buffer).strip():
                    segments.append(
                        ExtractedSegment(
                            text="\n".join(buffer).strip(),
                            section_heading=current_heading,
                        )
                    )
                    buffer.clear()
                current_heading = m.group(2).strip()
            else:
                buffer.append(line)

        if buffer and "\n".join(buffer).strip():
            segments.append(
                ExtractedSegment(
                    text="\n".join(buffer).strip(),
                    section_heading=current_heading,
                )
            )

        if not segments:
            raise ExtractionError("Markdown file contains no readable text.")

        return ExtractedDocument(segments=segments)


class PptxExtractor(BaseExtractor):
    supported_extensions = (".pptx",)

    def extract(self, file_path: Path) -> ExtractedDocument:
        try:
            prs = Presentation(str(file_path))
        except Exception as exc:
            raise ExtractionError(f"Failed to open PPTX: {exc}") from exc

        segments: List[ExtractedSegment] = []
        slide_count = len(prs.slides)

        for idx, slide in enumerate(prs.slides, start=1):
            title: Optional[str] = None
            if slide.shapes.title and slide.shapes.title.text:
                title = slide.shapes.title.text.strip()

            texts: List[str] = []
            for shape in slide.shapes:
                if shape.has_text_frame:
                    t = shape.text_frame.text.strip()
                    if t and t != title:
                        texts.append(t)
                elif shape.has_table:
                    for row in shape.table.rows:
                        cells = [c.text.strip() for c in row.cells]
                        if any(cells):
                            texts.append(" | ".join(cells))

            if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                notes = slide.notes_slide.notes_text_frame.text.strip()
                if notes:
                    texts.append(f"Speaker Notes: {notes}")

            combined = "\n\n".join(texts).strip()
            if combined or title:
                segments.append(
                    ExtractedSegment(
                        text=combined or (title or ""),
                        page_number=idx,
                        section_heading=title or f"Slide {idx}",
                    )
                )

        if not segments:
            raise ExtractionError("No extractable text found in PPTX.")

        return ExtractedDocument(segments=segments, page_count=slide_count)


class XlsxExtractor(BaseExtractor):
    supported_extensions = (".xlsx",)

    def extract(self, file_path: Path) -> ExtractedDocument:
        try:
            wb = openpyxl.load_workbook(str(file_path), read_only=True, data_only=True)
        except Exception as exc:
            raise ExtractionError(f"Failed to open XLSX: {exc}") from exc

        segments: List[ExtractedSegment] = []
        try:
            for sheet_name in wb.sheetnames:
                ws = wb[sheet_name]
                rows_text: List[str] = []
                headers: Optional[List[str]] = None
                for r_idx, row in enumerate(ws.iter_rows(values_only=True)):
                    vals = [str(v).strip() if v is not None else "" for v in row]
                    if not any(vals):
                        continue
                    if headers is None and r_idx == 0:
                        headers = vals
                        rows_text.append("Columns: " + " | ".join(h for h in headers if h))
                    else:
                        if headers and len(headers) == len(vals):
                            pairs = [
                                f"{h}: {v}"
                                for h, v in zip(headers, vals)
                                if h and v
                            ]
                            if pairs:
                                rows_text.append("; ".join(pairs))
                        else:
                            rows_text.append(" | ".join(v for v in vals if v))
                if rows_text:
                    segments.append(
                        ExtractedSegment(
                            text="\n".join(rows_text),
                            section_heading=f"Sheet: {sheet_name}",
                        )
                    )
        finally:
            wb.close()

        if not segments:
            raise ExtractionError("No extractable data found in XLSX.")

        return ExtractedDocument(segments=segments, page_count=len(segments))


class CsvExtractor(BaseExtractor):
    supported_extensions = (".csv",)

    def extract(self, file_path: Path) -> ExtractedDocument:
        raw_text = _read_text_with_fallback(file_path)
        reader = csv.reader(io.StringIO(raw_text))
        rows = [row for row in reader if any(cell.strip() for cell in row)]
        if not rows:
            raise ExtractionError("CSV file contains no data.")

        headers = [h.strip() for h in rows[0]]
        lines: List[str] = ["Columns: " + " | ".join(h for h in headers if h)]
        for row in rows[1:]:
            if len(row) == len(headers):
                pairs = [
                    f"{h}: {v.strip()}"
                    for h, v in zip(headers, row)
                    if h and v.strip()
                ]
                if pairs:
                    lines.append("; ".join(pairs))
            else:
                lines.append(" | ".join(c.strip() for c in row if c.strip()))

        return ExtractedDocument(
            segments=[ExtractedSegment(text="\n".join(lines), section_heading="CSV Table")]
        )


class HtmlExtractor(BaseExtractor):
    supported_extensions = (".html", ".htm")

    def extract(self, file_path: Path) -> ExtractedDocument:
        raw_html = _read_text_with_fallback(file_path)
        soup = BeautifulSoup(raw_html, "lxml")

        meta: Dict[str, Any] = {}
        if soup.title and soup.title.string:
            meta["title"] = soup.title.string.strip()

        for tag in soup(["script", "style", "noscript", "svg", "nav", "footer"]):
            tag.decompose()

        segments: List[ExtractedSegment] = []
        current_heading: Optional[str] = meta.get("title")
        buffer: List[str] = []

        for el in soup.find_all(["h1", "h2", "h3", "h4", "p", "li", "pre", "blockquote"]):
            txt = el.get_text(" ", strip=True)
            if not txt:
                continue
            if el.name in ("h1", "h2", "h3", "h4"):
                if buffer:
                    segments.append(
                        ExtractedSegment(
                            text="\n\n".join(buffer),
                            section_heading=current_heading,
                        )
                    )
                    buffer.clear()
                current_heading = txt
            else:
                buffer.append(txt)

        if buffer:
            segments.append(
                ExtractedSegment(
                    text="\n\n".join(buffer),
                    section_heading=current_heading,
                )
            )

        if not segments:
            fallback = soup.get_text("\n", strip=True)
            if not fallback:
                raise ExtractionError("No readable text found in HTML.")
            segments.append(ExtractedSegment(text=fallback, section_heading=current_heading))

        return ExtractedDocument(segments=segments, metadata=meta)
