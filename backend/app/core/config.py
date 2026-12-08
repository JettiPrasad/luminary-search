from pathlib import Path
from typing import List, Set
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Luminary Search"
    app_version: str = "1.0.0"
    debug: bool = False
    host: str = "127.0.0.1"
    port: int = 8000

    # Directories
    root_dir: Path = ROOT_DIR
    data_dir: Path = ROOT_DIR / "data"
    documents_dir: Path = ROOT_DIR / "data" / "documents"
    indexes_dir: Path = ROOT_DIR / "data" / "indexes"
    database_dir: Path = ROOT_DIR / "data" / "database"
    models_dir: Path = ROOT_DIR / "data" / "models"

    # Models
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    reranker_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"
    reranker_enabled: bool = False

    # Chunking
    chunk_size: int = 700
    chunk_overlap: int = 120

    # Retrieval defaults
    default_semantic_k: int = 25
    default_lexical_k: int = 25
    default_top_k: int = 10
    default_similarity_threshold: float = 0.0
    rrf_k: int = 60

    # Ingestion
    max_file_size_mb: int = 50
    ocr_enabled: bool = True
    allowed_extensions: Set[str] = {
        ".pdf",
        ".docx",
        ".doc",
        ".txt",
        ".md",
        ".markdown",
        ".pptx",
        ".xlsx",
        ".csv",
        ".html",
        ".htm",
    }

    # Security / CORS
    cors_origins: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]

    @property
    def database_path(self) -> Path:
        return self.database_dir / "semantic_search.db"

    def ensure_directories(self) -> None:
        for d in (
            self.data_dir,
            self.documents_dir,
            self.indexes_dir,
            self.database_dir,
            self.models_dir,
        ):
            d.mkdir(parents=True, exist_ok=True)


settings = Settings()
settings.ensure_directories()
