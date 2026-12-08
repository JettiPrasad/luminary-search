import React, { useEffect, useState } from 'react';
import { Check, Palette, Save } from 'lucide-react';
import { api } from '../services/api';
import type { SettingsResponse } from '../types/api';

interface SettingsPageProps {
  currentWallpaperLabel: string;
  onOpenCustomize: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  currentWallpaperLabel,
  onOpenCustomize,
}) => {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [embeddingModel, setEmbeddingModel] = useState('');
  const [rerankerEnabled, setRerankerEnabled] = useState(false);
  const [chunkSize, setChunkSize] = useState(700);
  const [chunkOverlap, setChunkOverlap] = useState(120);
  const [ocrEnabled, setOcrEnabled] = useState(true);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setEmbeddingModel(s.embedding_model);
        setRerankerEnabled(s.reranker_enabled);
        setChunkSize(s.chunk_size);
        setChunkOverlap(s.chunk_overlap);
        setOcrEnabled(s.ocr_enabled);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.updateSettings({
        embedding_model: embeddingModel,
        reranker_enabled: rerankerEnabled,
        chunk_size: chunkSize,
        chunk_overlap: chunkOverlap,
        ocr_enabled: ocrEnabled,
      });
      setSettings(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="p-8 text-center text-xs text-slate-500">Loading settings...</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Engine & Retrieval Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure appearance themes, local embedding models, chunking granularity, reranking, and OCR.
        </p>
      </div>

      {/* Appearance & Ambient Wallpapers */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-sm backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <Palette className="h-3.5 w-3.5 text-indigo-400" />
            Appearance & Wallpaper
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Active background: <span className="font-semibold text-[var(--text-primary)]">{currentWallpaperLabel}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCustomize}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
        >
          <Palette className="h-3.5 w-3.5" />
          Open Customize Drawer
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
      >
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Embedding Model
          </label>
          <select
            value={embeddingModel}
            onChange={(e) => setEmbeddingModel(e.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {settings.available_embedding_models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.language}, {m.dimension}d) — {m.id}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-slate-500">
            Switching models triggers background re-indexing of existing documents for the new vector space.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Chunk Size (characters)
            </label>
            <input
              type="number"
              min={200}
              max={2500}
              step={50}
              value={chunkSize}
              onChange={(e) => setChunkSize(Number(e.target.value))}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Chunk Overlap (characters)
            </label>
            <input
              type="number"
              min={0}
              max={500}
              step={20}
              value={chunkOverlap}
              onChange={(e) => setChunkOverlap(Number(e.target.value))}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Enable Cross-Encoder Reranking by default
              </div>
              <div className="text-xs text-slate-500">
                Re-scores top RRF candidates using {settings.reranker_model} (higher accuracy, slightly higher latency).
              </div>
            </div>
            <input
              type="checkbox"
              checked={rerankerEnabled}
              onChange={(e) => setRerankerEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Enable OCR for scanned PDFs
              </div>
              <div className="text-xs text-slate-500">
                Uses local Tesseract OCR when a PDF page contains no selectable text.
              </div>
            </div>
            <input
              type="checkbox"
              checked={ocrEnabled}
              onChange={(e) => setOcrEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
          </label>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          {savedToast && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Check className="h-4 w-4" /> Settings saved
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};
