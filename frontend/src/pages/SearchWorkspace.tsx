import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Clock,
  FileText,
  FolderOpen,
  Info,
  Paperclip,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { ResultCard } from '../components/ResultCard';
import { api } from '../services/api';
import type { PinnedShortcut } from '../theme/wallpapers';
import type {
  DocumentRecord,
  RetrievalMode,
  SearchHistoryItem,
  SearchResponse,
  SearchResultItem,
} from '../types/api';

interface SearchWorkspaceProps {
  documents: DocumentRecord[];
  recentHistory: SearchHistoryItem[];
  bookmarkedChunkIds: Set<string>;
  scopedDocIds: string[];
  scopedCollection: string;
  focusTrigger: number;
  initialQuery?: string;
  showPinnedShortcuts: boolean;
  showContinueExploring: boolean;
  pinnedShortcuts: PinnedShortcut[];
  onAddShortcut: (shortcut: Omit<PinnedShortcut, 'id'>) => void;
  onRemoveShortcut: (id: string) => void;
  onQueryConsumed?: () => void;
  onSearchExecuted?: () => void;
  onResultsStateChange?: (hasResults: boolean) => void;
  onRemoveScopedDoc: (docId: string) => void;
  onAddScopedDoc: (docId: string) => void;
  onClearScope: () => void;
  onSetScopedCollection: (col: string) => void;
  onToggleBookmark: (item: SearchResultItem) => void;
  onOpenSource: (documentId: string, chunkId?: string) => void;
  onTriggerUpload: () => void;
}

function getDynamicGreeting(): string {
  const now = new Date();
  const hour = now.getHours();
  const part = hour < 12 ? 'GOOD MORNING' : hour < 17 ? 'GOOD AFTERNOON' : 'GOOD EVENING';
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
  const day = now.getDate();
  const month = now.toLocaleDateString('en-US', { month: 'long' }).toUpperCase();
  return `${part} • ${weekday}, ${day} ${month}`;
}

export const SearchWorkspace: React.FC<SearchWorkspaceProps> = ({
  documents,
  recentHistory,
  bookmarkedChunkIds,
  scopedDocIds,
  scopedCollection,
  focusTrigger,
  initialQuery,
  showPinnedShortcuts,
  showContinueExploring,
  pinnedShortcuts,
  onAddShortcut,
  onRemoveShortcut,
  onQueryConsumed,
  onSearchExecuted,
  onResultsStateChange,
  onRemoveScopedDoc,
  onAddScopedDoc,
  onClearScope,
  onSetScopedCollection,
  onToggleBookmark,
  onOpenSource,
  onTriggerUpload,
}) => {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<RetrievalMode>('hybrid');
  const [topK, setTopK] = useState(10);
  const [useReranker, setUseReranker] = useState(false);
  const [selectedFileType, setSelectedFileType] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [showAddShortcut, setShowAddShortcut] = useState(false);
  const [shortcutKind, setShortcutKind] = useState<'document' | 'collection' | 'query'>('document');
  const [shortcutTarget, setShortcutTarget] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const shortcutPopoverRef = useRef<HTMLDivElement | null>(null);

  const indexedDocs = useMemo(
    () => documents.filter((d) => d.status === 'indexed'),
    [documents]
  );
  const collections = useMemo(
    () => Array.from(new Set(indexedDocs.map((d) => d.collection))).sort(),
    [indexedDocs]
  );
  const fileTypes = useMemo(
    () => Array.from(new Set(indexedDocs.map((d) => d.file_type))).sort(),
    [indexedDocs]
  );

  const scopedDocs = useMemo(
    () => indexedDocs.filter((d) => scopedDocIds.includes(d.id)),
    [indexedDocs, scopedDocIds]
  );

  // Auto-populate up to 4 quick-access shortcuts if user hasn't pinned custom ones yet
  const effectiveShortcuts: PinnedShortcut[] = useMemo(() => {
    if (pinnedShortcuts.length > 0) return pinnedShortcuts;
    return indexedDocs.slice(0, 4).map((d) => ({
      id: `auto-${d.id}`,
      kind: 'document' as const,
      label: d.filename,
      target: d.id,
    }));
  }, [pinnedShortcuts, indexedDocs]);

  const continueItems = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'query' | 'document';
      title: string;
      subtitle: string;
      action: () => void;
    }> = [];

    for (const h of recentHistory.slice(0, 2)) {
      items.push({
        id: `q-${h.id}`,
        kind: 'query',
        title: h.query,
        subtitle: `${h.mode.toUpperCase()} • ${h.result_count} hits • ${h.latency_ms} ms`,
        action: () => {
          setQuery(h.query);
          executeSearch(h.query);
        },
      });
    }

    for (const d of indexedDocs.slice(0, 3 - items.length)) {
      items.push({
        id: `d-${d.id}`,
        kind: 'document',
        title: d.filename,
        subtitle: `${d.file_type.toUpperCase()} • ${d.chunk_count} passages • ${d.collection}`,
        action: () => onOpenSource(d.id),
      });
    }

    return items.slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentHistory, indexedDocs]);

  useEffect(() => {
    onResultsStateChange?.(Boolean(response || loading));
  }, [response, loading, onResultsStateChange]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    if (focusTrigger > 0) {
      inputRef.current?.focus();
    }
  }, [focusTrigger]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        showFilters &&
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(e.target as Node)
      ) {
        setShowFilters(false);
      }
      if (
        showModeMenu &&
        modeMenuRef.current &&
        !modeMenuRef.current.contains(e.target as Node)
      ) {
        setShowModeMenu(false);
      }
      if (
        showAddShortcut &&
        shortcutPopoverRef.current &&
        !shortcutPopoverRef.current.contains(e.target as Node)
      ) {
        setShowAddShortcut(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showFilters, showModeMenu, showAddShortcut]);

  useEffect(() => {
    if (initialQuery) {
      setQuery(initialQuery);
      executeSearch(initialQuery);
      onQueryConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .searchSuggestions(query)
        .then(setSuggestions)
        .catch(() => {});
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  const executeSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim();
    if (!q) return;
    setShowSuggestions(false);
    setShowFilters(false);
    setShowModeMenu(false);
    setLoading(true);
    setError(null);
    try {
      const res = await api.search({
        query: q,
        top_k: topK,
        semantic_k: Math.max(25, topK * 2),
        lexical_k: Math.max(25, topK * 2),
        similarity_threshold: 0.0,
        mode,
        use_reranker: useReranker,
        collection: scopedCollection || undefined,
        file_types: selectedFileType ? [selectedFileType] : undefined,
        document_ids: scopedDocIds.length > 0 ? scopedDocIds : undefined,
      });
      setResponse(res);
      onSearchExecuted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleShortcutClick = (s: PinnedShortcut) => {
    if (s.kind === 'document') {
      onAddScopedDoc(s.target);
      inputRef.current?.focus();
    } else if (s.kind === 'collection') {
      onSetScopedCollection(s.target);
      inputRef.current?.focus();
    } else {
      setQuery(s.target);
      executeSearch(s.target);
    }
  };

  const handleSaveShortcut = (e: React.FormEvent) => {
    e.preventDefault();
    const t = shortcutTarget.trim();
    if (!t) return;
    let label = t;
    if (shortcutKind === 'document') {
      const doc = indexedDocs.find((d) => d.id === t);
      label = doc ? doc.filename : t;
    }
    onAddShortcut({ kind: shortcutKind, label, target: t });
    setShortcutTarget('');
    setShowAddShortcut(false);
  };

  const modeShortLabel =
    mode === 'hybrid' ? 'HYBRID (RRF)' : mode === 'semantic' ? 'SEMANTIC' : 'BM25';

  const isHero = !response && !loading;
  const greeting = useMemo(() => getDynamicGreeting(), []);

  return (
    <div
      className={`mx-auto max-w-4xl transition-all duration-300 ${
        isHero
          ? 'flex min-h-[calc(100vh-8.5rem)] flex-col items-center justify-between py-6'
          : 'space-y-6'
      }`}
    >
      {/* Top spacer in hero mode for vertical balance */}
      {isHero && <div className="h-2" />}

      {/* Hero Center Block / Sticky Search Header */}
      <div className={isHero ? 'w-full space-y-6' : 'sticky top-3 z-20 w-full'}>
        {isHero && (
          <div className="text-center space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-glass)] px-3.5 py-1 text-[10px] font-semibold tracking-widest text-[var(--text-secondary)] backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.9)]" />
              {greeting}
            </div>
            <h1 className="font-editorial text-4xl font-normal tracking-tight text-[var(--text-primary)] sm:text-5xl">
              Luminary Search
            </h1>
          </div>
        )}

        {/* Unified Pill Search Bar */}
        <div className="relative w-full">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              executeSearch();
            }}
          >
            <div className="flex items-center gap-2 rounded-full border-0 bg-white/80 p-1.5 pl-4 shadow-lg backdrop-blur-xl transition focus-within:ring-2 focus-within:ring-indigo-500/35 dark:bg-black/35 dark:shadow-[0_8px_32px_rgba(0,0,0,0.35)]">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />

              {/* Inline Upload Trigger */}
              <button
                type="button"
                onClick={onTriggerUpload}
                title="Add documents (Ctrl+U)"
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-indigo-500/15 hover:text-indigo-400"
              >
                <Paperclip className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">+ Add Docs</span>
              </button>

              <input
                ref={inputRef}
                type="text"
                value={query}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a natural-language question, or search your documents..."
                className="w-full min-w-0 bg-transparent px-1 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />

              {/* Inline Mode Selector Pill */}
              <div className="relative" ref={modeMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowModeMenu((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-slate-500/10 px-2.5 py-1.5 font-mono text-[10px] font-semibold tracking-wider text-[var(--text-primary)] transition hover:border-indigo-400/60"
                >
                  <Sparkles className="h-3 w-3 text-indigo-400" />
                  <span className="hidden md:inline">{modeShortLabel}</span>
                  <ChevronDown className="h-3 w-3 opacity-70" />
                </button>

                {showModeMenu && (
                  <div className="absolute right-0 top-10 z-30 w-52 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-2xl backdrop-blur-xl">
                    {(
                      [
                        { id: 'hybrid', label: 'Hybrid (RRF)', desc: 'Semantic + BM25 fusion' },
                        { id: 'semantic', label: 'Semantic Vector', desc: 'Conceptual meaning' },
                        { id: 'lexical', label: 'Lexical BM25', desc: 'Exact terms & IDs' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setMode(opt.id);
                          setShowModeMenu(false);
                        }}
                        className={`flex w-full flex-col rounded-xl px-3 py-2 text-left transition ${
                          mode === opt.id
                            ? 'bg-indigo-500/15 text-indigo-400'
                            : 'text-[var(--text-primary)] hover:bg-slate-500/10'
                        }`}
                      >
                        <span className="text-xs font-semibold">{opt.label}</span>
                        <span className="text-[10px] text-[var(--text-secondary)]">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Filters Popover Trigger */}
              <div className="relative" ref={filterPopoverRef}>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  title="Filters & Reranker"
                  className={`rounded-full p-2 transition ${
                    showFilters || selectedFileType || useReranker
                      ? 'bg-indigo-500/20 text-indigo-400'
                      : 'text-[var(--text-secondary)] hover:bg-slate-500/15 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>

                {showFilters && (
                  <div className="absolute right-0 top-11 z-30 w-72 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xl backdrop-blur-xl">
                    <div className="space-y-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <label className="flex cursor-pointer items-center gap-2 text-[var(--text-primary)]">
                          <input
                            type="checkbox"
                            checked={useReranker}
                            onChange={(e) => setUseReranker(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-400 text-indigo-600"
                          />
                          Cross-Encoder Reranker
                        </label>
                      </div>
                      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                        <span className="text-[var(--text-secondary)]">Top K Results</span>
                        <select
                          value={topK}
                          onChange={(e) => setTopK(Number(e.target.value))}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]"
                        >
                          {[5, 10, 15, 20, 30].map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-3">
                        <div>
                          <label className="mb-1 block text-[10px] font-medium text-[var(--text-secondary)]">
                            Collection
                          </label>
                          <select
                            value={scopedCollection}
                            onChange={(e) => onSetScopedCollection(e.target.value)}
                            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                          >
                            <option value="">All</option>
                            {collections.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-medium text-[var(--text-secondary)]">
                            Format
                          </label>
                          <select
                            value={selectedFileType}
                            onChange={(e) => setSelectedFileType(e.target.value)}
                            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                          >
                            <option value="">All</option>
                            {fileTypes.map((ft) => (
                              <option key={ft} value={ft}>
                                .{ft}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Circular Submit Button */}
              <button
                type="submit"
                disabled={loading || !query.trim()}
                title="Search"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white shadow-md shadow-indigo-500/30 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          {/* Suggestions Dropdown */}
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-4 right-4 z-30 mt-2 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl backdrop-blur-xl">
              <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Recent & Suggested
              </div>
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onMouseDown={() => {
                    setQuery(s);
                    executeSearch(s);
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-indigo-500/10"
                >
                  <Clock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span className="truncate">{s}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Active Document Scope Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-xs">
          {scopedDocs.length === 0 && !scopedCollection ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-glass)] px-3 py-1 text-[11px] font-medium text-[var(--text-secondary)] backdrop-blur-md">
              Scope: All Indexed ({indexedDocs.length})
            </span>
          ) : (
            <>
              {scopedCollection && (
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-400">
                  <FolderOpen className="h-3 w-3" />
                  {scopedCollection}
                  <button
                    type="button"
                    onClick={() => onSetScopedCollection('')}
                    className="ml-0.5 rounded-full p-0.5 hover:bg-indigo-500/25"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {scopedDocs.map((doc) => (
                <span
                  key={doc.id}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-400"
                >
                  <FileText className="h-3 w-3" />
                  <span className="max-w-[160px] truncate">{doc.filename}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveScopedDoc(doc.id)}
                    className="ml-0.5 rounded-full p-0.5 hover:bg-indigo-500/25"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={onClearScope}
                className="px-2 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Clear
              </button>
            </>
          )}

          {indexedDocs.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) onAddScopedDoc(e.target.value);
              }}
              aria-label="Scope search to document"
              className="rounded-full border border-dashed border-[var(--border-subtle)] bg-transparent px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:border-indigo-400 focus:outline-none"
            >
              <option value="">+ Scope file</option>
              {indexedDocs
                .filter((d) => !scopedDocIds.includes(d.id))
                .map((d) => (
                  <option key={d.id} value={d.id} className="bg-slate-900 text-slate-100">
                    {d.filename}
                  </option>
                ))}
            </select>
          )}
        </div>

        {/* Quick-Access Pinned Shortcuts Row (Hero only) */}
        {isHero && showPinnedShortcuts && (
          <div className="relative flex flex-wrap items-center justify-center gap-4 pt-2">
            {effectiveShortcuts.map((s) => {
              const isCustom = !s.id.startsWith('auto-');
              return (
                <div key={s.id} className="group relative flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleShortcutClick(s)}
                    title={s.label}
                    className="flex h-12 w-12 items-center justify-center rounded-2xl border-0 bg-white/75 text-slate-800 shadow-md backdrop-blur-xl transition hover:-translate-y-0.5 hover:bg-white/95 hover:text-indigo-600 dark:bg-black/30 dark:text-white/90 dark:hover:bg-white/15 dark:hover:text-indigo-300"
                  >
                    {s.kind === 'collection' ? (
                      <FolderOpen className="h-5 w-5" />
                    ) : s.kind === 'query' ? (
                      <Search className="h-5 w-5" />
                    ) : (
                      <FileText className="h-5 w-5" />
                    )}
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => onRemoveShortcut(s.id)}
                      title="Unpin shortcut"
                      className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-slate-800 text-white group-hover:flex hover:bg-red-500"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                  <span className="max-w-[76px] truncate text-[11px] font-medium text-[var(--text-secondary)]">
                    {s.label}
                  </span>
                </div>
              );
            })}

            {/* + Add Shortcut */}
            <div className="relative flex flex-col items-center gap-1.5" ref={shortcutPopoverRef}>
              <button
                type="button"
                onClick={() => setShowAddShortcut((v) => !v)}
                className="flex h-12 w-12 items-center justify-center rounded-2xl border-0 bg-white/60 text-slate-600 shadow-md backdrop-blur-xl transition hover:bg-white/85 hover:text-indigo-600 dark:bg-white/[0.06] dark:text-white/70 dark:hover:bg-white/[0.12] dark:hover:text-white"
                title="Pin a document, collection, or query"
              >
                <Plus className="h-5 w-5" />
              </button>
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">Add</span>

              {showAddShortcut && (
                <form
                  onSubmit={handleSaveShortcut}
                  className="absolute bottom-16 z-30 w-64 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-2xl backdrop-blur-xl space-y-2.5 text-xs"
                >
                  <div className="font-semibold text-[var(--text-primary)]">Pin Shortcut</div>
                  <select
                    value={shortcutKind}
                    onChange={(e) => {
                      setShortcutKind(e.target.value as 'document' | 'collection' | 'query');
                      setShortcutTarget('');
                    }}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="document">Document</option>
                    <option value="collection">Collection</option>
                    <option value="query">Saved Query</option>
                  </select>

                  {shortcutKind === 'document' ? (
                    <select
                      value={shortcutTarget}
                      onChange={(e) => setShortcutTarget(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    >
                      <option value="">Select document...</option>
                      {indexedDocs.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.filename}
                        </option>
                      ))}
                    </select>
                  ) : shortcutKind === 'collection' ? (
                    <select
                      value={shortcutTarget}
                      onChange={(e) => setShortcutTarget(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    >
                      <option value="">Select collection...</option>
                      {collections.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={shortcutTarget}
                      onChange={(e) => setShortcutTarget(e.target.value)}
                      placeholder="Enter query text..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={!shortcutTarget.trim()}
                    className="w-full rounded-lg bg-indigo-500 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-45"
                  >
                    Pin to Home
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="flex w-full items-center gap-2 rounded-xl border border-red-500/40 bg-red-950/60 p-4 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Skeleton Loader */}
      {loading && (
        <div className="w-full space-y-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="h-4 w-1/3 rounded bg-slate-500/20" />
              <div className="mt-4 space-y-2">
                <div className="h-3 w-full rounded bg-slate-500/20" />
                <div className="h-3 w-5/6 rounded bg-slate-500/20" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search Results */}
      {!loading && response && (
        <div className="w-full space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-[var(--text-primary)]">
                {response.total_results} {response.total_results === 1 ? 'passage' : 'passages'}{' '}
                found
              </span>
              <span>•</span>
              <span className="font-mono">{response.latency_ms} ms</span>
              <span>•</span>
              <span className="capitalize">{response.mode} mode</span>
              {response.reranker_used && (
                <>
                  <span>•</span>
                  <span className="text-amber-400">Cross-Encoder Reranked</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] opacity-85">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>Scores indicate ranking relevance, not factual certainty.</span>
            </div>
          </div>

          {response.results.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No matching passages found for "{response.query}".
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Try broadening your query, switching to Hybrid mode, or clearing scope filters.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {response.results.map((item) => (
                <ResultCard
                  key={item.chunk_id}
                  item={item}
                  query={response.query}
                  isBookmarked={bookmarkedChunkIds.has(item.chunk_id)}
                  onBookmark={onToggleBookmark}
                  onOpenSource={onOpenSource}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom "Continue Exploring" Glass Shelf (Hero only) */}
      {isHero && showContinueExploring && (
        <div className="w-full border-0 bg-transparent pt-4 shadow-none">
          {indexedDocs.length === 0 ? (
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 rounded-2xl border-0 bg-white/65 px-5 py-4 shadow-sm backdrop-blur-xl dark:bg-white/[0.06] dark:shadow-[0_4px_24px_rgba(0,0,0,0.18)]">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                  <Upload className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white/95">
                    Drop files anywhere or click "+ Add Docs"
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-white/65">
                    PDF, DOCX, TXT, Markdown, PPTX, XLSX, CSV, HTML — 100% local.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onTriggerUpload}
                className="shrink-0 rounded-full bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                Upload
              </button>
            </div>
          ) : (
            continueItems.length > 0 && (
              <div className="space-y-3 border-0 bg-transparent shadow-none">
                <div className="flex items-center justify-between px-1 drop-shadow-[0_1px_4px_rgba(255,255,255,0.85)] dark:drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]">
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-700 dark:text-white/75">
                    Continue Exploring
                  </span>
                  <span className="text-[10px] text-slate-700 dark:text-white/75">
                    {indexedDocs.length} indexed locally
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {continueItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.action}
                      className="flex items-start gap-2.5 rounded-2xl border-0 bg-white/65 p-3.5 text-left shadow-sm backdrop-blur-xl transition hover:bg-white/85 dark:bg-white/[0.06] dark:shadow-[0_4px_24px_rgba(0,0,0,0.18)] dark:hover:bg-white/[0.12]"
                    >
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                        {item.kind === 'query' ? (
                          <Clock className="h-3.5 w-3.5" />
                        ) : (
                          <FileText className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="min-w-0 drop-shadow-[0_1px_4px_rgba(255,255,255,0.75)] dark:drop-shadow-[0_1px_6px_rgba(0,0,0,0.55)]">
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-white/95">
                          {item.title}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-600 dark:text-white/65">
                          {item.subtitle}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};
