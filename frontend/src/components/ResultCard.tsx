import React, { useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  Quote,
  Sparkles,
} from 'lucide-react';
import type { SearchResultItem } from '../types/api';
import { HighlightText } from './HighlightText';

interface ResultCardProps {
  item: SearchResultItem;
  query: string;
  isBookmarked: boolean;
  onBookmark: (item: SearchResultItem) => void;
  onOpenSource: (documentId: string, highlightChunkId?: string) => void;
}

export const ResultCard: React.FC<ResultCardProps> = ({
  item,
  isBookmarked,
  onBookmark,
  onOpenSource,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedCite, setCopiedCite] = useState(false);

  const hasContext = Boolean(item.context_before || item.context_after);

  const handleCopyPassage = async () => {
    await navigator.clipboard.writeText(item.text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 1800);
  };

  const handleCopyCitation = async () => {
    const parts = [item.document_name];
    if (item.section_heading) parts.push(`Section: "${item.section_heading}"`);
    if (item.page_number) parts.push(`Page ${item.page_number}`);
    if (item.char_start != null && item.char_end != null) {
      parts.push(`Chars ${item.char_start}–${item.char_end}`);
    }
    const citation = `${parts.join(', ')}\n"${item.text.slice(0, 220)}${item.text.length > 220 ? '…' : ''}"`;
    await navigator.clipboard.writeText(citation);
    setCopiedCite(true);
    setTimeout(() => setCopiedCite(false), 1800);
  };

  return (
    <article className="animate-fade-in group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm backdrop-blur-md transition-all hover:border-indigo-400/60 hover:shadow-md dark:hover:border-indigo-500/50">
      {/* Top Meta Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600/10 font-mono text-xs font-semibold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
            #{item.rank}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onOpenSource(item.document_id, item.chunk_id)}
                className="flex items-center gap-1.5 text-left text-sm font-semibold text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
              >
                <FileText className="h-4 w-4 text-slate-400" />
                <span>{item.document_name}</span>
              </button>
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {item.file_type}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                {item.collection}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              {item.section_heading && (
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  § {item.section_heading}
                </span>
              )}
              {item.page_number != null && <span>• Page {item.page_number}</span>}
              {item.char_start != null && (
                <span className="font-mono text-[11px] opacity-75">
                  • offset {item.char_start}–{item.char_end}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Scores & Retrieval Method Badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          {item.retrieval_sources.map((src) => (
            <span
              key={src}
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                src === 'semantic'
                  ? 'bg-violet-500/10 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                  : src === 'lexical'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-amber-500/10 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
              }`}
            >
              {src}
            </span>
          ))}
          <span
            title="Ranking score (higher is more relevant)"
            className="ml-1 inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            <Sparkles className="h-3 w-3" />
            {item.scores.final_score.toFixed(4)}
          </span>
        </div>
      </div>

      {/* Expandable Context Before */}
      {expanded && item.context_before && (
        <div className="mt-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Preceding context
          </div>
          {item.context_before}
        </div>
      )}

      {/* Main Passage */}
      <div className="mt-3.5 text-[14.5px] leading-relaxed text-slate-800 dark:text-slate-200">
        <HighlightText text={item.text} keywords={item.matched_keywords} />
      </div>

      {/* Expandable Context After */}
      {expanded && item.context_after && (
        <div className="mt-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Following context
          </div>
          {item.context_after}
        </div>
      )}

      {/* Explanation & Score Diagnostics */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-950/50 dark:text-slate-400">
        <span>{item.explanation}</span>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          {item.scores.semantic_score != null && (
            <span>Cosine: {item.scores.semantic_score.toFixed(3)}</span>
          )}
          {item.scores.lexical_score != null && (
            <span>BM25: {item.scores.lexical_score.toFixed(2)}</span>
          )}
          {item.scores.rrf_score != null && (
            <span>RRF: {item.scores.rrf_score.toFixed(4)}</span>
          )}
          {item.scores.rerank_score != null && (
            <span>Rerank: {item.scores.rerank_score.toFixed(3)}</span>
          )}
        </div>
      </div>

      {/* Action Bar */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2">
          {hasContext && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  Hide Context
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Expand Context
                </>
              )}
            </button>
          )}
          <button
            onClick={() => onOpenSource(item.document_id, item.chunk_id)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Source
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleCopyPassage}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {copiedText ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedText ? 'Copied' : 'Copy'}
          </button>
          <button
            onClick={handleCopyCitation}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {copiedCite ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Quote className="h-3.5 w-3.5" />}
            {copiedCite ? 'Cited' : 'Cite'}
          </button>
          <button
            onClick={() => onBookmark(item)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              isBookmarked
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
            {isBookmarked ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>
    </article>
  );
};
