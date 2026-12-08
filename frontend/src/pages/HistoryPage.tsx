import React, { useEffect, useState } from 'react';
import { Clock, Search, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import type { SearchHistoryItem } from '../types/api';

interface HistoryPageProps {
  onRunQuery: (query: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ onRunQuery }) => {
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);

  const load = () => {
    api.searchHistory(50).then(setHistory).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const handleClear = async () => {
    await api.clearSearchHistory();
    setHistory([]);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Recent Searches
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click any previous query to re-run it immediately.
          </p>
        </div>
        {history.length > 0 && (
          <button
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:hover:bg-red-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear History
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
          <Clock className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            No search history yet
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/80">
          {history.map((item) => (
            <button
              key={item.id}
              onClick={() => onRunQuery(item.query)}
              className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Search className="h-4 w-4 shrink-0 text-indigo-500" />
                <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {item.query}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                <span className="rounded bg-slate-100 px-2 py-0.5 capitalize dark:bg-slate-800">
                  {item.mode}
                </span>
                <span>{item.result_count} hits</span>
                <span>{item.latency_ms} ms</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
