import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  FolderPlus,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type { DocumentRecord } from '../types/api';

interface LibraryDrawerProps {
  open: boolean;
  documents: DocumentRecord[];
  scopedDocIds: string[];
  onClose: () => void;
  onRefresh: () => void;
  onTriggerUpload: (collection: string) => void;
  onOpenSource: (documentId: string) => void;
  onSearchThisFile: (doc: DocumentRecord) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({
  open,
  documents,
  scopedDocIds,
  onClose,
  onRefresh,
  onTriggerUpload,
  onOpenSource,
  onSearchThisFile,
}) => {
  const [collectionInput, setCollectionInput] = useState('General');
  const [filterCollection, setFilterCollection] = useState<string>('');
  const [actionError, setActionError] = useState<string | null>(null);

  if (!open) return null;

  const collections = Array.from(new Set(documents.map((d) => d.collection))).sort();
  const visibleDocs = filterCollection
    ? documents.filter((d) => d.collection === filterCollection)
    : documents;

  const handleDelete = async (doc: DocumentRecord) => {
    setActionError(null);
    try {
      await api.deleteDocument(doc.id);
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleReindex = async (doc: DocumentRecord) => {
    setActionError(null);
    try {
      await api.reindexDocument(doc.id);
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Re-index failed.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Slide-over Panel */}
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl backdrop-blur-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800/80">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Document Library ({documents.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage local files, inspect chunks, or scope search to a file.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={onRefresh}
              title="Refresh list"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              title="Close drawer"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Inline Upload Bar */}
        <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800/80 dark:bg-slate-900/50">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700/80 dark:bg-slate-950/80">
              <FolderPlus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="text"
                value={collectionInput}
                onChange={(e) => setCollectionInput(e.target.value)}
                placeholder="Collection (e.g. General)"
                className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
              />
            </div>
            <button
              onClick={() => onTriggerUpload(collectionInput.trim() || 'General')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              Upload Files
            </button>
          </div>

          {collections.length > 1 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setFilterCollection('')}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  filterCollection === ''
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                All ({documents.length})
              </button>
              {collections.map((c) => (
                <button
                  key={c}
                  onClick={() => setFilterCollection(c === filterCollection ? '' : c)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                    filterCollection === c
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>

        {actionError && (
          <div className="mx-5 mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {actionError}
          </div>
        )}

        {/* Document Cards */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {visibleDocs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-800">
              <UploadCloud className="mx-auto h-8 w-8 text-indigo-400" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                No documents indexed yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Drag & drop files anywhere or click Upload Files above.
              </p>
            </div>
          ) : (
            visibleDocs.map((doc) => {
              const isScoped = scopedDocIds.includes(doc.id);
              return (
                <div
                  key={doc.id}
                  className={`rounded-xl border p-3.5 transition ${
                    isScoped
                      ? 'border-indigo-500/70 bg-indigo-50/50 dark:border-indigo-500/60 dark:bg-indigo-950/25'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {doc.filename}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {doc.file_type}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {doc.collection}
                          </span>
                          <span className="font-mono text-[11px]">
                            {formatBytes(doc.file_size)} • {doc.chunk_count} chunks •{' '}
                            {doc.word_count.toLocaleString()} words
                          </span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        doc.status === 'indexed'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : doc.status === 'failed'
                            ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {doc.status === 'indexed' && <CheckCircle2 className="h-3 w-3" />}
                      {doc.status === 'failed' && <AlertTriangle className="h-3 w-3" />}
                      {(doc.status === 'queued' || doc.status === 'processing') && (
                        <Clock className="h-3 w-3 animate-spin" />
                      )}
                      <span className="capitalize">{doc.status}</span>
                    </span>
                  </div>

                  {doc.error_message && (
                    <p className="mt-2 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-xs text-red-600 dark:text-red-300">
                      {doc.error_message}
                    </p>
                  )}

                  {/* Card Actions */}
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                    <button
                      onClick={() => onSearchThisFile(doc)}
                      disabled={doc.status !== 'indexed'}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-40 dark:text-indigo-300"
                    >
                      <Search className="h-3.5 w-3.5" />
                      Search this file
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => onOpenSource(doc.id)}
                        title="Inspect extracted chunks"
                        className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-indigo-300"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleReindex(doc)}
                        title="Re-index document"
                        className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-indigo-300"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(doc)}
                        title="Delete document"
                        className="rounded-lg p-1.5 text-slate-600 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
