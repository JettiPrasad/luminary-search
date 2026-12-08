from pathlib import Path
from typing import Dict, Type

from app.ingestion.base import BaseExtractor, ExtractedDocument, ExtractionError
from app.ingestion.extractors import (
    CsvExtractor,
    DocExtractor,
    DocxExtractor,
    HtmlExtractor,
    PDFExtractor,
    PptxExtractor,
    TextExtractor,
    XlsxExtractor,
)


class ExtractorRegistry:
    """Modular registry mapping file extensions to document extractors."""

    def __init__(self) -> None:
        self._extractors: Dict[str, BaseExtractor] = {}
        for cls in (
            PDFExtractor,
            DocxExtractor,
            DocExtractor,
            TextExtractor,
            PptxExtractor,
            XlsxExtractor,
            CsvExtractor,
            HtmlExtractor,
        ):
            self.register(cls)

    def register(self, extractor_cls: Type[BaseExtractor]) -> None:
        instance = extractor_cls()
        for ext in instance.supported_extensions:
            self._extractors[ext.lower()] = instance

    def is_supported(self, extension: str) -> bool:
        return extension.lower() in self._extractors

    def extract(self, file_path: Path) -> ExtractedDocument:
        if not file_path.exists():
            raise ExtractionError(f"File does not exist: {file_path.name}")
        if file_path.stat().st_size == 0:
            raise ExtractionError("File is empty (0 bytes).")

        ext = file_path.suffix.lower()
        extractor = self._extractors.get(ext)
        if not extractor:
            raise ExtractionError(f"Unsupported file type: {ext}")

        return extractor.extract(file_path)


extractor_registry = ExtractorRegistry()
