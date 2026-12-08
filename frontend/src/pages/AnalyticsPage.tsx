import React, { useEffect, useState } from 'react';
import { Activity, Cpu, Database, FileText, Gauge, Layers } from 'lucide-react';
import { api } from '../services/api';
import type { AnalyticsResponse } from '../types/api';

export const AnalyticsPage: React.FC = () => {
  const [data, setData] = useState<AnalyticsResponse | null>(null);

  useEffect(() => {
    api.analytics().then(setData).catch(() => {});
  }, []);

  if (!data) {
    return <div className="p-8 text-center text-xs text-slate-500">Loading analytics...</div>;
  }

  const stats = [
    {
      label: 'Indexed Documents',
      value: `${data.indexed_documents} / ${data.total_documents}`,
      icon: FileText,
    },
    {
      label: 'Indexed Passages',
      value: data.total_chunks.toLocaleString(),
      icon: Layers,
    },
    {
      label: 'FAISS Vectors',
      value: data.vector_index_size.toLocaleString(),
      icon: Database,
    },
    {
      label: 'Avg Search Latency',
      value: `${data.avg_search_latency_ms} ms`,
      icon: Gauge,
    },
    {
      label: 'Total Searches',
      value: data.total_searches.toLocaleString(),
      icon: Activity,
    },
    {
      label: 'Cached Embeddings',
      value: data.cached_embeddings_count.toLocaleString(),
      icon: Cpu,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Search & Index Analytics
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Real-time metrics for your local vector index, embedding cache, and query latency.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-xs font-medium">{s.label}</span>
              <s.icon className="h-4 w-4 text-indigo-500" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
              {s.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Active Retrieval Configuration
          </h3>
          <dl className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Embedding Model</dt>
              <dd className="font-mono font-medium text-slate-800 dark:text-slate-200">
                {data.embedding_model}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Vector Dimension</dt>
              <dd className="font-mono font-medium text-slate-800 dark:text-slate-200">
                {data.embedding_dimension}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Retrieval Method</dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">
                Hybrid (FAISS + BM25 + RRF)
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Default Cross-Encoder Reranker</dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">
                {data.reranker_enabled ? 'Enabled' : 'Disabled'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Total Indexed Words</dt>
              <dd className="font-mono font-medium text-slate-800 dark:text-slate-200">
                {data.total_words.toLocaleString()}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Document Format Breakdown
          </h3>
          {Object.keys(data.file_type_breakdown).length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No documents indexed yet.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {Object.entries(data.file_type_breakdown).map(([ext, count]) => (
                <div key={ext} className="flex items-center justify-between text-xs">
                  <span className="font-mono uppercase text-slate-600 dark:text-slate-300">
                    .{ext}
                  </span>
                  <span className="rounded-full bg-indigo-500/10 px-2.5 py-0.5 font-mono font-semibold text-indigo-600 dark:text-indigo-300">
                    {count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
