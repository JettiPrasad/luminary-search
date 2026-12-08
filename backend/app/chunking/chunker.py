import hashlib
import re
from dataclasses import dataclass
from typing import List, Optional

from app.ingestion.base import ExtractedDocument
from app.preprocessing.cleaner import detect_heading, segment_sentences


@dataclass
class TextChunk:
    chunk_id: str
    document_id: str
    chunk_index: int
    text: str
    section_heading: Optional[str]
    page_number: Optional[int]
    char_start: int
    char_end: int
    word_count: int
    text_hash: str


class IntelligentChunker:
    """Paragraph-, heading-, and sentence-aware document chunker with configurable size & overlap."""

    def __init__(self, chunk_size: int = 700, chunk_overlap: int = 120) -> None:
        self.chunk_size = max(150, chunk_size)
        self.chunk_overlap = max(0, min(chunk_overlap, self.chunk_size // 2))

    def chunk_document(self, document_id: str, doc: ExtractedDocument) -> List[TextChunk]:
        chunks: List[TextChunk] = []
        chunk_index = 0
        global_offset = 0
        active_heading: Optional[str] = None

        for seg in doc.segments:
            if seg.section_heading:
                active_heading = seg.section_heading

            paragraphs = [p.strip() for p in re.split(r"\n{2,}", seg.text) if p.strip()]
            units: List[tuple[str, Optional[str]]] = []

            for para in paragraphs:
                lines = [ln.strip() for ln in para.splitlines() if ln.strip()]
                if len(lines) == 1:
                    maybe_heading = detect_heading(lines[0])
                    if maybe_heading:
                        active_heading = maybe_heading
                        continue
                elif len(lines) > 1:
                    maybe_heading = detect_heading(lines[0])
                    if maybe_heading:
                        active_heading = maybe_heading
                        para = "\n".join(lines[1:]).strip()
                        if not para:
                            continue

                # If paragraph fits in chunk_size, keep it whole; else split into sentences
                if len(para) <= self.chunk_size:
                    units.append((para, active_heading))
                else:
                    sentences = segment_sentences(para)
                    if not sentences:
                        sentences = [para]
                    for sent in sentences:
                        if len(sent) <= self.chunk_size:
                            units.append((sent, active_heading))
                        else:
                            # Hard-wrap extraordinarily long single sentence on word boundaries
                            words = sent.split()
                            cur: List[str] = []
                            cur_len = 0
                            for w in words:
                                if cur_len + len(w) + 1 > self.chunk_size and cur:
                                    units.append((" ".join(cur), active_heading))
                                    cur = [w]
                                    cur_len = len(w)
                                else:
                                    cur.append(w)
                                    cur_len += len(w) + 1
                            if cur:
                                units.append((" ".join(cur), active_heading))

            # Pack units into chunks with overlap within the segment
            current_parts: List[str] = []
            current_len = 0
            current_heading = active_heading
            seg_start_offset = global_offset

            def emit_chunk(parts: List[str], heading: Optional[str], start_off: int) -> None:
                nonlocal chunk_index
                body = "\n\n".join(parts).strip()
                if not body:
                    return
                text_hash = hashlib.sha256(body.encode("utf-8")).hexdigest()
                chunks.append(
                    TextChunk(
                        chunk_id=f"{document_id}_c{chunk_index:04d}",
                        document_id=document_id,
                        chunk_index=chunk_index,
                        text=body,
                        section_heading=heading,
                        page_number=seg.page_number,
                        char_start=start_off,
                        char_end=start_off + len(body),
                        word_count=len(body.split()),
                        text_hash=text_hash,
                    )
                )
                chunk_index += 1

            for unit_text, unit_heading in units:
                if unit_heading != current_heading and current_parts:
                    emit_chunk(current_parts, current_heading, seg_start_offset)
                    seg_start_offset += sum(len(p) + 2 for p in current_parts)
                    current_parts = []
                    current_len = 0
                    current_heading = unit_heading

                added_len = len(unit_text) + (2 if current_parts else 0)
                if current_parts and current_len + added_len > self.chunk_size:
                    emit_chunk(current_parts, current_heading, seg_start_offset)
                    # Build overlap from tail of current_parts
                    overlap_parts: List[str] = []
                    overlap_len = 0
                    if self.chunk_overlap > 0:
                        for p in reversed(current_parts):
                            if overlap_len + len(p) <= self.chunk_overlap or not overlap_parts:
                                if len(p) <= self.chunk_overlap * 1.5:
                                    overlap_parts.insert(0, p)
                                    overlap_len += len(p) + 2
                                else:
                                    # Take trailing sentences/words up to chunk_overlap
                                    tail = p[-self.chunk_overlap :].lstrip()
                                    space_idx = tail.find(" ")
                                    if space_idx != -1:
                                        tail = tail[space_idx + 1 :]
                                    if tail:
                                        overlap_parts.insert(0, tail)
                                    break
                            else:
                                break
                    seg_start_offset += max(1, current_len - overlap_len)
                    current_parts = overlap_parts
                    current_len = sum(len(p) for p in current_parts) + max(0, 2 * (len(current_parts) - 1))

                current_parts.append(unit_text)
                current_len += len(unit_text) + (2 if len(current_parts) > 1 else 0)
                if current_heading is None:
                    current_heading = unit_heading

            if current_parts:
                emit_chunk(current_parts, current_heading, seg_start_offset)

            global_offset += len(seg.text) + 2

        return chunks
