import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bookmark,
  CheckCircle2,
  Clock,
  FolderOpen,
  Library,
  Loader2,
  Menu,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { AmbientBackground } from './components/AmbientBackground';
import { CustomizeDrawer } from './components/CustomizeDrawer';
import { DocumentViewerModal } from './components/DocumentViewerModal';
import { LibraryDrawer } from './components/LibraryDrawer';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { BookmarksPage } from './pages/BookmarksPage';
import { HistoryPage } from './pages/HistoryPage';
import { SearchWorkspace } from './pages/SearchWorkspace';
import { SettingsPage } from './pages/SettingsPage';
import { api } from './services/api';
import {
  WALLPAPER_PRESETS,
  applyWallpaperTheme,
  deleteCustomPicture,
  listCustomPictures,
  loadCustomizeSettings,
  loadPinnedShortcuts,
  saveCustomPicture,
  saveCustomizeSettings,
  savePinnedShortcuts,
  type CustomPicture,
  type CustomizeSettings,
  type PinnedShortcut,
} from './theme/wallpapers';
import type {
  BookmarkItem,
  DocumentRecord,
  SearchHistoryItem,
  SearchResultItem,
} from './types/api';

type PageKey = 'search' | 'bookmarks' | 'history' | 'analytics' | 'settings';

interface UploadToast {
  status: 'uploading' | 'indexing' | 'done' | 'error';
  message: string;
}

export default function App() {
  const [page, setPage] = useState<PageKey>('search');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [libraryDrawerOpen, setLibraryDrawerOpen] = useState(false);
  const [customizeDrawerOpen, setCustomizeDrawerOpen] = useState(false);

  const [customize, setCustomize] = useState<CustomizeSettings>(() => loadCustomizeSettings());
  const [customPictures, setCustomPictures] = useState<CustomPicture[]>([]);
  const [pinnedShortcuts, setPinnedShortcuts] = useState<PinnedShortcut[]>(() =>
    loadPinnedShortcuts()
  );
  const [hasSearchResults, setHasSearchResults] = useState(false);

  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [recentHistory, setRecentHistory] = useState<SearchHistoryItem[]>([]);

  const [scopedDocIds, setScopedDocIds] = useState<string[]>([]);
  const [scopedCollection, setScopedCollection] = useState<string>('');
  const [pendingQuery, setPendingQuery] = useState<string | undefined>(undefined);
  const [focusSearchTrigger, setFocusSearchTrigger] = useState(0);

  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [viewerChunkId, setViewerChunkId] = useState<string | undefined>(undefined);

  // Global drag-and-drop & upload toast
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragCounter = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadCollectionRef = useRef<string>('General');
  const [uploadToast, setUploadToast] = useState<UploadToast | null>(null);
  const wasIndexingRef = useRef(false);

  useEffect(() => {
    applyWallpaperTheme(customize.wallpaper);
    saveCustomizeSettings(customize);
  }, [customize]);

  useEffect(() => {
    listCustomPictures().then(setCustomPictures).catch(() => {});
  }, []);

  const handleUpdateCustomize = (patch: Partial<CustomizeSettings>) => {
    setCustomize((prev) => ({ ...prev, ...patch }));
  };

  const handleUploadPicture = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      const pic: CustomPicture = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        dataUrl,
        createdAt: Date.now(),
      };
      await saveCustomPicture(pic);
      const all = await listCustomPictures();
      setCustomPictures(all);
      handleUpdateCustomize({ wallpaper: `custom:${pic.id}` });
    };
    reader.readAsDataURL(file);
  };

  const handleDeletePicture = async (id: string) => {
    await deleteCustomPicture(id);
    const all = await listCustomPictures();
    setCustomPictures(all);
    if (customize.wallpaper === `custom:${id}`) {
      handleUpdateCustomize({ wallpaper: 'silk' });
    }
  };

  const handleAddShortcut = (s: Omit<PinnedShortcut, 'id'>) => {
    const next: PinnedShortcut[] = [
      ...pinnedShortcuts,
      { ...s, id: `pin-${Date.now()}` },
    ];
    setPinnedShortcuts(next);
    savePinnedShortcuts(next);
  };

  const handleRemoveShortcut = (id: string) => {
    const next = pinnedShortcuts.filter((s) => s.id !== id);
    setPinnedShortcuts(next);
    savePinnedShortcuts(next);
  };

  const refreshDocuments = useCallback(() => {
    api.listDocuments().then(setDocuments).catch(() => {});
  }, []);

  const refreshBookmarks = useCallback(() => {
    api.listBookmarks().then(setBookmarks).catch(() => {});
  }, []);

  const refreshHistory = useCallback(() => {
    api.searchHistory(6).then(setRecentHistory).catch(() => {});
  }, []);

  useEffect(() => {
    refreshDocuments();
    refreshBookmarks();
    refreshHistory();
  }, [refreshDocuments, refreshBookmarks, refreshHistory]);

  const activeIndexingCount = documents.filter(
    (d) => d.status === 'queued' || d.status === 'processing'
  ).length;
  const indexedCount = documents.filter((d) => d.status === 'indexed').length;

  useEffect(() => {
    if (activeIndexingCount > 0) {
      wasIndexingRef.current = true;
      setUploadToast({
        status: 'indexing',
        message: `Indexing ${activeIndexingCount} ${activeIndexingCount === 1 ? 'document' : 'documents'} locally...`,
      });
      const id = setInterval(refreshDocuments, 1200);
      return () => clearInterval(id);
    } else if (wasIndexingRef.current) {
      wasIndexingRef.current = false;
      setUploadToast({
        status: 'done',
        message: `Indexing complete — ${indexedCount} ${indexedCount === 1 ? 'document' : 'documents'} ready to search.`,
      });
      const timer = setTimeout(() => setUploadToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [activeIndexingCount, indexedCount, refreshDocuments]);

  const handleUploadFiles = useCallback(
    async (files: File[], collection = 'General') => {
      if (files.length === 0) return;
      setUploadToast({
        status: 'uploading',
        message: `Uploading ${files.length} ${files.length === 1 ? 'file' : 'files'}...`,
      });
      try {
        const res = await api.uploadDocuments(files, collection);
        refreshDocuments();
        if (res.accepted_files === 0) {
          const firstMsg = res.uploaded[0]?.message || 'No new files accepted.';
          setUploadToast({ status: 'error', message: firstMsg });
          setTimeout(() => setUploadToast(null), 4000);
        } else {
          setUploadToast({
            status: 'indexing',
            message: `Queued ${res.accepted_files} ${res.accepted_files === 1 ? 'file' : 'files'} for indexing...`,
          });
        }
      } catch (err) {
        setUploadToast({
          status: 'error',
          message: err instanceof Error ? err.message : 'Upload failed.',
        });
        setTimeout(() => setUploadToast(null), 4500);
      }
    },
    [refreshDocuments]
  );

  const triggerUploadPicker = useCallback((collection = 'General') => {
    uploadCollectionRef.current = collection;
    fileInputRef.current?.click();
  }, []);

  // Global keyboard shortcuts: Ctrl/Cmd+B (sidebar), Ctrl/Cmd+U (upload)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
      } else if (mod && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        triggerUploadPicker('General');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerUploadPicker]);

  // Global drag-and-drop handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingOver(true);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDraggingOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      handleUploadFiles(files, scopedCollection || 'General');
    }
  };

  const collections = Array.from(new Set(documents.map((d) => d.collection))).sort();
  const bookmarkedChunkIds = new Set(bookmarks.map((b) => b.chunk_id));

  const handleToggleBookmark = async (item: SearchResultItem) => {
    const existing = bookmarks.find((b) => b.chunk_id === item.chunk_id);
    if (existing) {
      await api.deleteBookmark(existing.id);
    } else {
      await api.createBookmark({
        chunk_id: item.chunk_id,
        document_id: item.document_id,
        query: '',
      });
    }
    refreshBookmarks();
  };

  const handleDeleteBookmark = async (id: number) => {
    await api.deleteBookmark(id);
    refreshBookmarks();
  };

  const handleOpenSource = (documentId: string, chunkId?: string) => {
    setViewerDocId(documentId);
    setViewerChunkId(chunkId);
  };

  const handleSearchThisFile = (doc: DocumentRecord) => {
    setScopedDocIds((prev) => (prev.includes(doc.id) ? prev : [...prev, doc.id]));
    setLibraryDrawerOpen(false);
    setPage('search');
    setFocusSearchTrigger((n) => n + 1);
  };

  const currentWallpaperLabel = customize.wallpaper.startsWith('custom:')
    ? customPictures.find((p) => `custom:${p.id}` === customize.wallpaper)?.name || 'Custom Picture'
    : WALLPAPER_PRESETS.find((w) => w.id === customize.wallpaper)?.name || 'Silk';

  const navItems: { key: PageKey; label: string; icon: React.ElementType; badge?: number }[] = [
    { key: 'search', label: 'Semantic Search', icon: Search },
    { key: 'history', label: 'Recent Searches', icon: Clock },
    { key: 'bookmarks', label: 'Bookmarks', icon: Bookmark, badge: bookmarks.length },
    { key: 'analytics', label: 'Analytics', icon: BarChart3 },
    { key: 'settings', label: 'Settings', icon: Settings },
  ];

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between p-4 drop-shadow-[0_1px_6px_rgba(255,255,255,0.85)] dark:drop-shadow-[0_1px_8px_rgba(0,0,0,0.65)]">
      <div className="space-y-6 overflow-y-auto pr-0.5">
        {/* Brand */}
        <div className="flex items-center justify-between px-1.5">
          <button
            onClick={() => setPage('search')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/25">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white/95">
                Luminary
              </div>
              <div className="text-[10px] text-slate-600 dark:text-white/65">Document AI</div>
            </div>
          </button>
          <button
            onClick={() => setSidebarCollapsed(true)}
            className="hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 lg:inline-flex dark:text-white/65 dark:hover:bg-white/10"
            title="Collapse sidebar (Ctrl+B)"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const active = page === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  setPage(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-indigo-500/75 text-white shadow-lg shadow-indigo-950/30 backdrop-blur-md'
                    : 'text-slate-900 hover:bg-slate-900/5 dark:text-white/95 dark:hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge != null && item.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-900/10 text-slate-700 dark:bg-white/15 dark:text-white/90'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Collections */}
        {collections.length > 0 && (
          <div>
            <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-white/65">
              Collections
            </div>
            <div className="space-y-0.5">
              {collections.map((col) => {
                const isSelected = page === 'search' && scopedCollection === col;
                return (
                  <button
                    key={col}
                    onClick={() => {
                      setScopedCollection((prev) => (prev === col ? '' : col));
                      setPage('search');
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-xs transition ${
                      isSelected
                        ? 'bg-indigo-500/25 font-medium text-indigo-700 dark:text-indigo-300'
                        : 'text-slate-800 hover:bg-slate-900/5 dark:text-white/85 dark:hover:bg-white/10'
                    }`}
                  >
                    <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{col}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Recent Searches */}
        {recentHistory.length > 0 && (
          <div>
            <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-white/65">
              Recent Queries
            </div>
            <div className="space-y-0.5">
              {recentHistory.slice(0, 5).map((h) => (
                <button
                  key={h.id}
                  onClick={() => {
                    setPendingQuery(h.query);
                    setPage('search');
                    setMobileMenuOpen(false);
                  }}
                  title={h.query}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs text-slate-800 transition hover:bg-slate-900/5 dark:text-white/85 dark:hover:bg-white/10"
                >
                  <Clock className="h-3 w-3 shrink-0 opacity-70" />
                  <span className="truncate">{h.query}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Pinned Status Footer across ALL views */}
      <div className="mt-3 space-y-2 pt-3">
        {activeIndexingCount > 0 && (
          <div className="flex items-center gap-2 rounded-xl bg-amber-500/15 px-3 py-2 text-xs text-amber-700 backdrop-blur-md dark:text-amber-300">
            <Activity className="h-3.5 w-3.5 animate-pulse shrink-0" />
            <span className="truncate font-medium">
              Indexing {activeIndexingCount} {activeIndexingCount === 1 ? 'doc' : 'docs'}...
            </span>
          </div>
        )}
        <div className="flex items-center gap-2 px-2 text-[11px] font-medium text-slate-700 dark:text-white/75">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span>100% Local • Offline Ready</span>
        </div>
      </div>
    </div>
  );

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex min-h-screen bg-transparent text-[var(--text-primary)]"
    >
      {/* Ambient Animated / Parallax Wallpaper Layer */}
      <AmbientBackground
        wallpaper={customize.wallpaper}
        customPictures={customPictures}
        animated={customize.animatedWallpaper}
        parallax={customize.parallaxMotion}
        dimmed={page !== 'search' || hasSearchResults}
      />

      {/* Hidden Global File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.doc,.txt,.md,.markdown,.pptx,.xlsx,.csv,.html,.htm"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) {
            handleUploadFiles(files, uploadCollectionRef.current || 'General');
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Global Drag-and-Drop Overlay */}
      {isDraggingOver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-6 backdrop-blur-md">
          <div className="flex max-w-md flex-col items-center rounded-3xl border-2 border-dashed border-indigo-400 bg-slate-900/90 p-10 text-center shadow-2xl">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-400">
              <UploadCloud className="h-9 w-9" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-white">Drop files to index locally</h3>
            <p className="mt-1.5 text-xs text-slate-300">
              PDF, DOCX, DOC, TXT, Markdown, PPTX, XLSX, CSV, HTML — indexed immediately without
              leaving your search.
            </p>
          </div>
        </div>
      )}

      {/* Desktop Collapsible Sidebar */}
      {!sidebarCollapsed && (
        <aside className="relative z-10 hidden w-64 shrink-0 border-0 bg-transparent shadow-none lg:block">
          <div className="sticky top-0 h-screen">{SidebarContent}</div>
        </aside>
      )}

      {/* Mobile Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-50 w-64 bg-[var(--bg-surface)] backdrop-blur-xl">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1 text-[var(--text-secondary)]"
            >
              <X className="h-5 w-5" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col bg-transparent">
        {/* Top Header Bar */}
        <header className="flex items-center justify-between border-0 bg-transparent px-4 py-3 shadow-none sm:px-6">
          <div className="flex items-center gap-2 drop-shadow-[0_1px_6px_rgba(255,255,255,0.85)] dark:drop-shadow-[0_1px_8px_rgba(0,0,0,0.65)]">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-900/5 lg:hidden dark:text-white/80 dark:hover:bg-white/10"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            {sidebarCollapsed && (
              <button
                onClick={() => setSidebarCollapsed(false)}
                className="hidden rounded-lg p-1.5 text-slate-700 hover:bg-slate-900/5 lg:inline-flex dark:text-white/80 dark:hover:bg-white/10"
                title="Expand sidebar (Ctrl+B)"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            <span className="text-xs font-medium text-slate-700 dark:text-white/75">
              {page === 'search'
                ? 'Unified Search Workspace'
                : page === 'history'
                  ? 'Search History'
                  : page === 'bookmarks'
                    ? 'Saved Passages'
                    : page === 'analytics'
                      ? 'Index Analytics'
                      : 'Engine Settings'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCustomizeDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1.5 text-xs font-medium text-slate-900 shadow-sm backdrop-blur-md transition hover:bg-white/90 dark:bg-white/10 dark:text-white/95 dark:hover:bg-white/15"
              title="Customize wallpaper & dashboard"
            >
              <Palette className="h-3.5 w-3.5 text-indigo-400" />
              <span className="hidden sm:inline">Customize</span>
            </button>
            <button
              onClick={() => setLibraryDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-slate-900 shadow-sm backdrop-blur-md transition hover:bg-white/90 dark:bg-white/10 dark:text-white/95 dark:hover:bg-white/15"
            >
              <Library className="h-3.5 w-3.5 text-indigo-400" />
              <span>Library ({documents.length})</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {page === 'search' && (
            <SearchWorkspace
              documents={documents}
              recentHistory={recentHistory}
              bookmarkedChunkIds={bookmarkedChunkIds}
              scopedDocIds={scopedDocIds}
              scopedCollection={scopedCollection}
              focusTrigger={focusSearchTrigger}
              initialQuery={pendingQuery}
              showPinnedShortcuts={customize.pinnedShortcuts}
              showContinueExploring={customize.continueExploring}
              pinnedShortcuts={pinnedShortcuts}
              onAddShortcut={handleAddShortcut}
              onRemoveShortcut={handleRemoveShortcut}
              onQueryConsumed={() => setPendingQuery(undefined)}
              onSearchExecuted={refreshHistory}
              onResultsStateChange={setHasSearchResults}
              onRemoveScopedDoc={(id) =>
                setScopedDocIds((prev) => prev.filter((x) => x !== id))
              }
              onAddScopedDoc={(id) =>
                setScopedDocIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
              }
              onClearScope={() => {
                setScopedDocIds([]);
                setScopedCollection('');
              }}
              onSetScopedCollection={setScopedCollection}
              onToggleBookmark={handleToggleBookmark}
              onOpenSource={handleOpenSource}
              onTriggerUpload={() => triggerUploadPicker(scopedCollection || 'General')}
            />
          )}
          {page === 'bookmarks' && (
            <BookmarksPage
              bookmarks={bookmarks}
              onDelete={handleDeleteBookmark}
              onOpenSource={handleOpenSource}
            />
          )}
          {page === 'history' && (
            <HistoryPage
              onRunQuery={(q) => {
                setPendingQuery(q);
                setPage('search');
              }}
            />
          )}
          {page === 'analytics' && <AnalyticsPage />}
          {page === 'settings' && (
            <SettingsPage
              currentWallpaperLabel={currentWallpaperLabel}
              onOpenCustomize={() => setCustomizeDrawerOpen(true)}
            />
          )}
        </main>

        {/* Consistent Bottom Status Footer across all views */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-0 bg-transparent px-6 py-2.5 text-[11px] text-slate-600 drop-shadow-[0_1px_6px_rgba(255,255,255,0.85)] dark:text-white/65 dark:drop-shadow-[0_1px_8px_rgba(0,0,0,0.65)]">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>100% Local • Offline Ready</span>
          </div>
          <div className="hidden sm:flex items-center gap-3 font-mono text-[10px] opacity-80">
            <span>/ Focus Search</span>
            <span>•</span>
            <span>Ctrl+U Upload</span>
            <span>•</span>
            <span>Ctrl+B Sidebar</span>
          </div>
        </footer>
      </div>

      {/* Non-blocking Upload & Indexing Progress Toast */}
      {uploadToast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs shadow-xl backdrop-blur-xl">
          {(uploadToast.status === 'uploading' || uploadToast.status === 'indexing') && (
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400 shrink-0" />
          )}
          {uploadToast.status === 'done' && (
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          )}
          {uploadToast.status === 'error' && (
            <X className="h-4 w-4 text-red-500 shrink-0" />
          )}
          <span className="font-medium text-[var(--text-primary)]">{uploadToast.message}</span>
          <button
            onClick={() => setUploadToast(null)}
            className="rounded p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Slide-Over Customize Drawer */}
      <CustomizeDrawer
        open={customizeDrawerOpen}
        settings={customize}
        customPictures={customPictures}
        onClose={() => setCustomizeDrawerOpen(false)}
        onUpdateSettings={handleUpdateCustomize}
        onUploadPicture={handleUploadPicture}
        onDeletePicture={handleDeletePicture}
      />

      {/* Slide-Over Document Library Drawer */}
      <LibraryDrawer
        open={libraryDrawerOpen}
        documents={documents}
        scopedDocIds={scopedDocIds}
        onClose={() => setLibraryDrawerOpen(false)}
        onRefresh={refreshDocuments}
        onTriggerUpload={(col) => triggerUploadPicker(col)}
        onOpenSource={handleOpenSource}
        onSearchThisFile={handleSearchThisFile}
      />

      {/* Document Passage Inspector Modal */}
      <DocumentViewerModal
        documentId={viewerDocId}
        highlightChunkId={viewerChunkId}
        onClose={() => {
          setViewerDocId(null);
          setViewerChunkId(undefined);
        }}
      />
    </div>
  );
}
