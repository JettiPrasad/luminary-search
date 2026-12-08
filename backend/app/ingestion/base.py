from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


class ExtractionError(Exception):
    """Raised when a document cannot be extracted or is corrupted/empty."""


@dataclass
class ExtractedSegment:
    text: str
    page_number: Optional[int] = None
    section_heading: Optional[str] = None


@dataclass
class ExtractedDocument:
    segments: List[ExtractedSegment]
    page_count: Optional[int] = None
    metadata: Dict[str, Any] = field(default_factory=dict)
    warnings: List[str] = field(default_factory=list)


class BaseExtractor(ABC):
    supported_extensions: Tuple[str, ...] = ()

    @abstractmethod
    def extract(self, file_path: Path) -> ExtractedDocument:
        raise NotImplementedError
