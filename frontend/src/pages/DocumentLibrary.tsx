import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  FolderPlus,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../services/api';
import type { DocumentRecord, DocumentUploadResponse } from '../types/api';

interface DocumentLibraryProps {
  documents: DocumentRecord[];
  activeCollectionFilter?: string;
  onClearCollectionFilter?: () => void;
  onRefresh: () => void;
  onOpenSource: (documentId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DocumentLibrary: React.FC<DocumentLibraryProps> = ({
  documents,
  activeCollectionFilter,
  onClearCollectionFilter,
  onRefresh,
  onOpenSource,
}) => {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [collection, setCollection] = useState('General');
  const [uploadReport, setUploadReport] = useState<DocumentUploadResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const visibleDocs = activeCollectionFilter
    ? documents.filter((d) => d.collection === activeCollectionFilter)
    : documents;

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setError(null);
    setUploadReport(null);
    try {
      const res = await api.uploadDocuments(Array.from(fileList), collection.trim() || 'General');
      setUploadReport(res);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (doc: DocumentRecord) => {
    try {
      await api.deleteDocument(doc.id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleReindex = async (doc: DocumentRecord) => {
    try {
      await api.reindexDocument(doc.id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-index failed.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Upload Zone */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Upload & Index Documents
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Supports PDF, DOCX, DOC, TXT, Markdown, PPTX, XLSX, CSV, HTML (up to 50 MB each).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <FolderPlus className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
              placeholder="Collection name"
              className="w-40 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 transition ${
            dragging
              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
              : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-950/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.doc,.txt,.md,.markdown,.pptx,.xlsx,.csv,.html,.htm"
            onChange={(e) => handleFiles(e.target.files)}
            className="hidden"
          />
          {uploading ? (
            <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
          ) : (
            <UploadCloud className="h-8 w-8 text-indigo-500" />
          )}
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
            {uploading ? 'Uploading files...' : 'Drag & drop files here, or click to browse'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Batch upload supported • Automatic duplicate detection • Local-only processing
          </p>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {uploadReport && (
          <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              Upload summary: {uploadReport.accepted_files} queued, {uploadReport.skipped_files} skipped
            </div>
            <div className="space-y-1">
              {uploadReport.uploaded.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                  <span className="truncate font-medium">{item.filename}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                      item.status === 'queued' || item.status === 'indexed'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : item.status === 'duplicate'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-red-500/15 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {item.message}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Document Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Indexed Library ({visibleDocs.length})
            </h3>
            {activeCollectionFilter && (
              <button
                onClick={onClearCollectionFilter}
                className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-300"
              >
                Collection: {activeCollectionFilter} ×
              </button>
            )}
          </div>
          <button
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {visibleDocs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No documents in this view yet. Upload files above to begin indexing.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {visibleDocs.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {doc.filename}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {doc.file_type}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {doc.collection}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{formatBytes(doc.file_size)}</span>
                      {doc.page_count != null && <span>• {doc.page_count} pages</span>}
                      <span>• {doc.chunk_count} chunks</span>
                      <span>• {doc.word_count.toLocaleString()} words</span>
                    </div>
                    {doc.error_message && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">{doc.error_message}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {/* Status Pill */}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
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

                  <button
                    onClick={() => onOpenSource(doc.id)}
                    title="Inspect extracted passages"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleReindex(doc)}
                    title="Re-index document"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(doc)}
                    title="Delete document"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
