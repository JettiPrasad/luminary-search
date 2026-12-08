import React from 'react';
import { Bookmark, ExternalLink, FileText, Trash2 } from 'lucide-react';
import type { BookmarkItem } from '../types/api';

interface BookmarksPageProps {
  bookmarks: BookmarkItem[];
  onDelete: (id: number) => void;
  onOpenSource: (documentId: string, chunkId?: string) => void;
}

export const BookmarksPage: React.FC<BookmarksPageProps> = ({
  bookmarks,
  onDelete,
  onOpenSource,
}) => {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Saved Passages ({bookmarks.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Bookmarked passages and citations from your semantic searches.
          </p>
        </div>
      </div>

      {bookmarks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
          <Bookmark className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            No bookmarks yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Click "Save" on any search result card to bookmark it here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {bookmarks.map((bm) => (
            <div
              key={bm.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-indigo-500" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {bm.document_name}
                  </span>
                  {bm.section_heading && (
                    <span className="text-xs text-slate-500">• § {bm.section_heading}</span>
                  )}
                  {bm.page_number != null && (
                    <span className="text-xs text-slate-500">• Page {bm.page_number}</span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onOpenSource(bm.document_id, bm.chunk_id)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800"
                    title="Open source"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => onDelete(bm.id)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    title="Remove bookmark"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {bm.query && (
                <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Saved from query: <span className="font-medium italic">"{bm.query}"</span>
                </div>
              )}
              <p className="mt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {bm.text}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
