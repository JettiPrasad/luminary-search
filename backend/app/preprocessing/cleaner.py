import re
import unicodedata
from collections import Counter
from typing import List, Optional

from app.ingestion.base import ExtractedDocument, ExtractedSegment


def normalize_text(text: str) -> str:
    """Normalize Unicode, line endings, extraction artifacts, and whitespace while preserving paragraphs."""
    if not text:
        return ""
    text = unicodedata.normalize("NFC", text)
    # Remove null bytes and zero-width characters
    text = re.sub(r"[\x00\u200b\u200c\u200d\ufeff]", "", text)
    # Replace non-breaking spaces and tabs
    text = text.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
    # Fix hyphenated line breaks from PDF extraction (e.g. "infor-\nmation" -> "information")
    text = re.sub(r"([A-Za-z])-\n([a-z])", r"\1\2", text)
    # Collapse multiple spaces/tabs on each line
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    cleaned = "\n".join(lines)
    # Collapse 3+ newlines into paragraph break
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def remove_repeated_headers_footers(segments: List[ExtractedSegment]) -> List[ExtractedSegment]:
    """Strip repeating top/bottom header or footer lines across multi-page documents."""
    if len(segments) < 4:
        return segments

    first_lines: Counter[str] = Counter()
    last_lines: Counter[str] = Counter()
    split_lines: List[List[str]] = []

    for seg in segments:
        lines = [ln.strip() for ln in seg.text.splitlines() if ln.strip()]
        split_lines.append(lines)
        if lines:
            if len(lines[0]) <= 80:
                first_lines[lines[0]] += 1
            if len(lines[-1]) <= 80:
                last_lines[lines[-1]] += 1

    threshold = max(3, int(len(segments) * 0.5))
    repeated_headers = {k for k, v in first_lines.items() if v >= threshold}
    repeated_footers = {k for k, v in last_lines.items() if v >= threshold}

    if not repeated_headers and not repeated_footers:
        return segments

    cleaned_segments: List[ExtractedSegment] = []
    for seg, lines in zip(segments, split_lines):
        if lines and lines[0] in repeated_headers:
            lines = lines[1:]
        if lines and lines[-1] in repeated_footers:
            lines = lines[:-1]
        new_text = "\n".join(lines).strip()
        if new_text:
            cleaned_segments.append(
                ExtractedSegment(
                    text=new_text,
                    page_number=seg.page_number,
                    section_heading=seg.section_heading,
                )
            )
    return cleaned_segments


def detect_heading(line: str) -> Optional[str]:
    """Heuristically detect a standalone heading line when no explicit heading metadata exists."""
    s = line.strip()
    if not s or len(s) > 90 or len(s) < 3:
        return None
    if s.endswith((".", ",", ";", "?", "!")):
        return None
    # Numbered section headings like "1. Introduction" or "2.3 Memory Management"
    if re.match(r"^(?:\d+\.)+\s+[A-Z][\w\s,:\-&/()]{2,80}$", s):
        return s
    # Markdown-style heading
    if re.match(r"^#{1,4}\s+.+$", s):
        return s.lstrip("#").strip()
    # Short Title-Case or ALL-CAPS heading without terminal punctuation
    words = s.split()
    if 1 <= len(words) <= 8:
        if s.isupper() and any(c.isalpha() for c in s):
            return s
    return None


def segment_sentences(text: str) -> List[str]:
    """Split text into sentences while respecting common abbreviations and numbers."""
    text = text.strip()
    if not text:
        return []
    # Split on sentence-ending punctuation followed by whitespace and capital/quote/digit
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(\[])", text)
    sentences: List[str] = []
    for part in parts:
        p = part.strip()
        if not p:
            continue
        # Merge back if previous ended with common abbreviation
        if sentences and re.search(
            r"\b(?:e\.g|i\.e|vs|Dr|Mr|Ms|Mrs|Prof|Fig|Eq|No|Vol|al|Inc|Ltd|St)\.$",
            sentences[-1],
        ):
            sentences[-1] = f"{sentences[-1]} {p}"
        else:
            sentences.append(p)
    return sentences


def preprocess_document(extracted: ExtractedDocument) -> ExtractedDocument:
    """Apply full preprocessing pipeline to an ExtractedDocument."""
    normalized_segments: List[ExtractedSegment] = []
    for seg in extracted.segments:
        norm = normalize_text(seg.text)
        if norm:
            normalized_segments.append(
                ExtractedSegment(
                    text=norm,
                    page_number=seg.page_number,
                    section_heading=seg.section_heading,
                )
            )

    cleaned_segments = remove_repeated_headers_footers(normalized_segments)
    return ExtractedDocument(
        segments=cleaned_segments,
        page_count=extracted.page_count,
        metadata=extracted.metadata,
        warnings=extracted.warnings,
    )
