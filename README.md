# Luminary Search â€” Local Semantic Search Engine for Document Intelligence

A local, privacy-first semantic document search and intelligence platform built with **FastAPI**, **Sentence Transformers**, **FAISS**, **BM25**, **SQLite**, and **React + TypeScript + Tailwind CSS**.

## Key Capabilities

- **Unified Search & Upload Workspace**:
  - **Zero-Switch Indexing**: Upload documents directly via the inline search bar trigger (`+ Add Docs`), global drag-and-drop overlay from anywhere in the app, or keyboard shortcut (`Ctrl/Cmd + U`), with non-blocking progress feedback and immediate search availability.
  - **Active Document Scope Bar**: Filter queries across all indexed documents or target specific files and collections using interactive scope pills directly beneath the search bar.
  - **Slide-Over Document Library Drawer**: Inspect document metadata (`size â€¢ chunks â€¢ words`), filter by collection, preview passages, re-index, delete, or launch a scoped search (`Search this file`) without leaving your active search results.
- **Customizable Ambient Dashboard & Themes**:
  - **Seamless Borderless Glass UI**: Centered editorial hero search view with dynamic time-of-day greeting, pinned quick-access shortcuts, and a **Continue Exploring** shelf that smoothly docks into a sticky top bar when results load.
  - **Live & Atmospheric Wallpapers (`Customize` Drawer)**: 9 built-in dark presetsâ€”including GPU-accelerated animated live shaders (**Silk**, **Borealis**, **Liquid**) and atmospheric gradients (**Glow**, **Aurora**, **Peaks**, **Dunes**, **Ocean**, **Nebula**)â€”plus a **Daylight** light mode.
  - **Offline Custom Wallpapers & Motion Controls**: Upload custom local wallpapers (`JPG`, `PNG`, `WEBP`) persisted offline in `IndexedDB`, with toggles for animated background motion, mouse-driven parallax depth, pinned shortcuts, and the recent activity shelf.
- **Multi-Format Document Ingestion**: Supports `.pdf` (with optional Tesseract OCR for scanned pages), `.docx`, `.doc`, `.txt`, `.md`/`.markdown`, `.pptx`, `.xlsx`, `.csv`, and `.html`/`.htm`.
- **Intelligent Preprocessing & Chunking**: Unicode normalization, PDF hyphenation & header/footer cleanup, paragraph/heading/sentence-boundary-aware chunking with configurable chunk size & overlap, and full source-location tracking (filename, page number, section heading, character offsets).
- **Hybrid Retrieval Pipeline**:
  1. **Dense Vector Search** via `BAAI/bge-small-en-v1.5` (384-dim, CPU-optimized) or `intfloat/multilingual-e5-small` stored in a persistent **FAISS** `IndexIDMap2(IndexFlatIP)` index.
  2. **Lexical Search** via **BM25Okapi** (`rank_bm25`) for exact terminology, acronyms, and identifiers.
  3. **Reciprocal Rank Fusion (RRF)** combining semantic and lexical rankings with transparent score breakdowns.
  4. **Optional Cross-Encoder Reranking** (`cross-encoder/ms-marco-MiniLM-L-6-v2`) for top-candidate re-scoring.
- **Persistent Local Storage**: SQLite (`data/database/semantic_search.db`) stores document metadata, chunks, persistent embedding cache (keyed by SHA-256 + model name), search history, bookmarks, and settings.
- **Research & Power-User Tools**: Inline retrieval mode switcher, filter popover (`Cross-Encoder Reranker`, `Top K`, `Collection`, `Format`), keyword highlighting, expandable surrounding context, citation copying, bookmarks, analytics, and a collapsible sidebar.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `/` | Focus the search input |
| `Ctrl/Cmd + U` | Open the document upload file picker from anywhere |
| `Ctrl/Cmd + B` | Toggle the left navigation sidebar |
| `Esc` | Close active drawers (`Library`, `Customize`) or preview modals |

## Architecture

```text
semantic-search-engine/
â”œâ”€â”€ backend/
â”‚   â”œâ”€â”€ app/
â”‚   â”‚   â”œâ”€â”€ api/            # FastAPI REST endpoints
â”‚   â”‚   â”œâ”€â”€ chunking/       # Paragraph/heading/sentence-aware chunker
â”‚   â”‚   â”œâ”€â”€ core/           # Config, logging, central SearchEngineService
â”‚   â”‚   â”œâ”€â”€ database/       # Thread-safe SQLite manager + embedding cache
â”‚   â”‚   â”œâ”€â”€ embeddings/     # Sentence Transformers CPU engine
â”‚   â”‚   â”œâ”€â”€ ingestion/      # Modular format extractors & registry
â”‚   â”‚   â”œâ”€â”€ models/         # Pydantic v2 schemas
â”‚   â”‚   â”œâ”€â”€ preprocessing/  # Normalization, header/footer & sentence cleanup
â”‚   â”‚   â”œâ”€â”€ reranking/      # Optional Cross-Encoder reranker
â”‚   â”‚   â”œâ”€â”€ retrieval/      # FAISS vector store, BM25, Hybrid RRF engine
â”‚   â”‚   â””â”€â”€ main.py         # FastAPI app + lifespan + CORS + timing
â”‚   â”œâ”€â”€ tests/              # Automated pytest suite
â”‚   â””â”€â”€ requirements.txt
â”œâ”€â”€ frontend/
â”‚   â””â”€â”€ src/
â”‚       â”œâ”€â”€ components/     # AmbientBackground, CustomizeDrawer, LibraryDrawer, ResultCard, DocumentViewerModal
â”‚       â”œâ”€â”€ pages/          # SearchWorkspace, History, Bookmarks, Analytics, SettingsPage
â”‚       â”œâ”€â”€ theme/          # Wallpaper definitions, IndexedDB custom wallpaper store & theme tokens
â”‚       â””â”€â”€ styles/         # Tailwind CSS & GPU-accelerated ambient keyframe animations
â”œâ”€â”€ scripts/                # Retrieval evaluation benchmark
â”œâ”€â”€ data/                   # Local documents, FAISS indexes, SQLite DB, models
â”œâ”€â”€ .env.example
â”œâ”€â”€ README.md
â””â”€â”€ run_local.bat           # One-click Windows launcher
```

## Application Screenshots

### Home Page

![Luminary Search Home Page](screenshots/Luminar%20Search%20home%20page.png)

### Search Results

![Luminary Search Results](screenshots/Luminar%20search%20search%20results%20image.png)
