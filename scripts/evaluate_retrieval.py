"""Controlled Retrieval Evaluation Script: Semantic vs Lexical vs Hybrid RRF vs Hybrid + Reranker."""
import json
import math
import sys
import tempfile
import time
from pathlib import Path
from typing import Dict, List

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.core.config import settings
from app.core.service import SearchEngineService
from app.database.db import DatabaseManager
from app.models.schemas import RetrievalMode, SearchRequest

CORPUS = {
    "ml_foundations.md": (
        "# Supervised Learning\n\n"
        "Machine learning models learn patterns from historical datasets and use those patterns to make predictions on unseen inputs.\n\n"
        "# Neural Network Limitations\n\n"
        "Deep neural networks require large labeled datasets, consume significant compute, and often behave as opaque black boxes lacking interpretability."
    ),
    "operating_systems.md": (
        "# Virtual Memory\n\n"
        "Operating systems manage memory by mapping virtual addresses to physical RAM frames using page tables and a Translation Lookaside Buffer (TLB).\n\n"
        "# CPU Scheduling\n\n"
        "Preemptive CPU schedulers such as Round-Robin and Completely Fair Scheduler allocate processor time slices across runnable threads."
    ),
    "databases.md": (
        "# Relational Normalization\n\n"
        "Database normalization decomposes tables into First, Second, and Third Normal Form to eliminate redundant storage and update anomalies.\n\n"
        "# Indexing\n\n"
        "B-Tree indexes accelerate range queries and point lookups on disk-resident relational tables."
    ),
    "networking.md": (
        "# Transport Protocols\n\n"
        "TCP guarantees ordered, reliable byte-stream delivery with three-way handshakes and congestion control, whereas UDP sends lightweight connectionless datagrams."
    ),
    "security.md": (
        "# Asymmetric Cryptography\n\n"
        "Public-key cryptography uses a mathematically linked key pair where data encrypted with a public key can only be decrypted by the corresponding private key."
    ),
}

EVAL_QUERIES = [
    {
        "query": "How do computers learn from previous information?",
        "expected_doc": "ml_foundations.md",
        "expected_substring": "historical datasets",
    },
    {
        "query": "Explain how operating systems manage memory.",
        "expected_doc": "operating_systems.md",
        "expected_substring": "virtual addresses",
    },
    {
        "query": "Which document discusses CPU scheduling?",
        "expected_doc": "operating_systems.md",
        "expected_substring": "Round-Robin",
    },
    {
        "query": "What are the limitations of neural networks?",
        "expected_doc": "ml_foundations.md",
        "expected_substring": "opaque black boxes",
    },
    {
        "query": "Find passages describing database normalization.",
        "expected_doc": "databases.md",
        "expected_substring": "Third Normal Form",
    },
    {
        "query": "What is the difference between TCP and UDP?",
        "expected_doc": "networking.md",
        "expected_substring": "connectionless datagrams",
    },
    {
        "query": "How does TLB speed up address translation?",
        "expected_doc": "operating_systems.md",
        "expected_substring": "Translation Lookaside Buffer",
    },
    {
        "query": "How do public and private keys work in encryption?",
        "expected_doc": "security.md",
        "expected_substring": "mathematically linked key pair",
    },
]


def evaluate_mode(
    svc: SearchEngineService,
    mode: RetrievalMode,
    use_reranker: bool,
    k: int = 3,
) -> Dict[str, float]:
    precisions: List[float] = []
    recalls: List[float] = []
    mrrs: List[float] = []
    ndcgs: List[float] = []
    latencies: List[float] = []

    for item in EVAL_QUERIES:
        t0 = time.perf_counter()
        res = svc.search_engine.search(
            SearchRequest(
                query=item["query"],
                mode=mode,
                top_k=k,
                use_reranker=use_reranker,
            ),
            record_history=False,
        )
        latencies.append((time.perf_counter() - t0) * 1000)

        rel_rank = None
        hits = 0
        for idx, r in enumerate(res.results[:k], start=1):
            is_rel = (
                r.document_name == item["expected_doc"]
                and item["expected_substring"].lower() in r.text.lower()
            )
            if is_rel:
                hits += 1
                if rel_rank is None:
                    rel_rank = idx

        precisions.append(hits / k)
        recalls.append(1.0 if hits > 0 else 0.0)
        mrrs.append(1.0 / rel_rank if rel_rank else 0.0)
        ndcgs.append(1.0 / math.log2(rel_rank + 1) if rel_rank else 0.0)

    n = len(EVAL_QUERIES)
    return {
        f"Precision@{k}": round(sum(precisions) / n, 4),
        f"Recall@{k}": round(sum(recalls) / n, 4),
        "MRR": round(sum(mrrs) / n, 4),
        f"nDCG@{k}": round(sum(ndcgs) / n, 4),
        "AvgLatencyMs": round(sum(latencies) / n, 2),
    }


def main() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        settings.documents_dir = tmp_path / "docs"
        settings.indexes_dir = tmp_path / "idx"
        settings.database_dir = tmp_path / "db"
        settings.chunk_size = 350
        settings.chunk_overlap = 50
        settings.ensure_directories()

        svc = SearchEngineService(db=DatabaseManager(settings.database_dir / "eval.db"))
        for fname, text in CORPUS.items():
            svc.handle_upload(fname, text.encode("utf-8"), collection="Eval", run_async=False)

        # Warm up embedding model before timing
        svc.embedder.warmup()

        configs = [
            ("Lexical (BM25)", RetrievalMode.LEXICAL, False),
            ("Semantic (Dense)", RetrievalMode.SEMANTIC, False),
            ("Hybrid (RRF)", RetrievalMode.HYBRID, False),
            ("Hybrid + Reranker", RetrievalMode.HYBRID, True),
        ]

        report = {}
        print("\n=== Retrieval Evaluation Report (K=3, Queries=8) ===")
        for label, mode, rerank in configs:
            metrics = evaluate_mode(svc, mode, rerank, k=3)
            report[label] = metrics
            print(f"{label:20s} -> {metrics}")

        out_path = ROOT / "data" / "evaluation_report.json"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"\nSaved evaluation report to {out_path}")
        svc.shutdown()


if __name__ == "__main__":
    main()
