import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, Loader2, X } from 'lucide-react';
import { api } from '../services/api';
import type { DocumentDetailResponse } from '../types/api';

interface DocumentViewerModalProps {
  documentId: string | null;
  highlightChunkId?: string;
  onClose: () => void;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  documentId,
  highlightChunkId,
  onClose,
}) => {
  const [detail, setDetail] = useState<DocumentDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const targetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!documentId) {
      setDetail(null);
      return;
    }
    setLoading(true);
    setError(null);
    api
      .getDocument(documentId)
      .then((res) => {
        setDetail(res);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [documentId]);

  useEffect(() => {
    if (detail && highlightChunkId && targetRef.current) {
      targetRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [detail, highlightChunkId]);

  if (!documentId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                {detail?.document.filename || 'Document Inspector'}
              </h2>
              {detail && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {detail.document.file_type.toUpperCase()} • {detail.document.chunk_count} passages •{' '}
                  {detail.document.word_count.toLocaleString()} words
                  {detail.document.page_count ? ` • ${detail.document.page_count} pages` : ''}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={api.getDocumentFileUrl(documentId)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Open Raw File
            </a>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loading && (
            <div className="flex items-center justify-center py-16 text-slate-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading extracted document passages...
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          {detail &&
            detail.chunks.map((c) => {
              const isTarget = c.chunk_id === highlightChunkId;
              return (
                <div
                  key={c.chunk_id}
                  ref={isTarget ? targetRef : undefined}
                  className={`rounded-xl border p-4 transition ${
                    isTarget
                      ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/30 dark:bg-indigo-950/30'
                      : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40'
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                        Passage #{c.chunk_index + 1}
                      </span>
                      {c.section_heading && (
                        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] dark:bg-slate-800">
                          § {c.section_heading}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px]">
                      {c.page_number != null && <span className="mr-3">Page {c.page_number}</span>}
                      <span>{c.word_count} words</span>
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {c.text}
                  </p>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
};
