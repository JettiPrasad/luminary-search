import React, { useRef } from 'react';
import { ImagePlus, Sun, Trash2, X } from 'lucide-react';
import {
  WALLPAPER_PRESETS,
  type CustomPicture,
  type CustomizeSettings,
} from '../theme/wallpapers';

interface CustomizeDrawerProps {
  open: boolean;
  settings: CustomizeSettings;
  customPictures: CustomPicture[];
  onClose: () => void;
  onUpdateSettings: (patch: Partial<CustomizeSettings>) => void;
  onUploadPicture: (file: File) => void;
  onDeletePicture: (id: string) => void;
}

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <label className="flex cursor-pointer items-center justify-between py-2">
    <span className="text-xs font-medium text-[var(--text-primary)]">{label}</span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-indigo-500' : 'bg-slate-600/50'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-1'
        }`}
        style={{ transform: checked ? 'translateX(18px)' : 'translateX(3px)' }}
      />
    </button>
  </label>
);

export const CustomizeDrawer: React.FC<CustomizeDrawerProps> = ({
  open,
  settings,
  customPictures,
  onClose,
  onUpdateSettings,
  onUploadPicture,
  onDeletePicture,
}) => {
  const picInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const gridPresets = WALLPAPER_PRESETS.filter((w) => w.row >= 1);
  const daylightPreset = WALLPAPER_PRESETS.find((w) => w.id === 'daylight');

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
      />

      <aside className="relative z-10 flex h-full w-[340px] max-w-full flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl backdrop-blur-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h2 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Customize
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-slate-500/15 hover:text-[var(--text-primary)]"
            aria-label="Close customize drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* WALLPAPER (3x3 Grid) */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[10px] font-semibold uppercase tracking-widest text-[var(--text-secondary)]">
                Wallpaper
              </h3>
              {daylightPreset && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ wallpaper: daylightPreset.id })}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium transition ${
                    settings.wallpaper === 'daylight'
                      ? 'bg-indigo-500 text-white'
                      : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Sun className="h-3 w-3" />
                  Daylight
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {gridPresets.map((preset) => {
                const active = settings.wallpaper === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateSettings({ wallpaper: preset.id })}
                    className={`group relative aspect-[4/3] overflow-hidden rounded-xl transition ${
                      active
                        ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-[var(--bg-canvas)]'
                        : 'border border-white/10 hover:border-white/30'
                    }`}
                    style={{ background: preset.thumbnail }}
                  >
                    {preset.isLive && (
                      <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[8px] font-bold tracking-wider text-white backdrop-blur-xs">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        LIVE
                      </span>
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 py-1 text-left text-[10px] font-medium text-white">
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* YOUR PICTURES */}
          <section>
            <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-secondary)]">
              Your Pictures
            </h3>
            <input
              ref={picInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadPicture(f);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => picInputRef.current?.click()}
                className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--border-subtle)] bg-slate-500/5 p-2 text-center text-[10px] font-medium text-[var(--text-secondary)] transition hover:border-indigo-400 hover:text-indigo-400"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Add pictures</span>
              </button>

              {customPictures.map((pic) => {
                const key = `custom:${pic.id}`;
                const active = settings.wallpaper === key;
                return (
                  <div
                    key={pic.id}
                    className={`group relative aspect-[4/3] overflow-hidden rounded-xl ${
                      active
                        ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-[var(--bg-canvas)]'
                        : 'border border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ wallpaper: key })}
                      className="h-full w-full"
                    >
                      <img
                        src={pic.dataUrl}
                        alt={pic.name}
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePicture(pic.id)}
                      title="Remove picture"
                      className="absolute right-1 top-1 hidden rounded-full bg-black/65 p-1 text-white group-hover:block hover:bg-red-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* THIS PAGE */}
          <section className="border-t border-[var(--border-subtle)] pt-4">
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-secondary)]">
              This Page
            </h3>
            <div className="divide-y divide-[var(--border-subtle)]">
              <ToggleRow
                label="Animated wallpaper"
                checked={settings.animatedWallpaper}
                onChange={(v) => onUpdateSettings({ animatedWallpaper: v })}
              />
              <ToggleRow
                label="Parallax motion"
                checked={settings.parallaxMotion}
                onChange={(v) => onUpdateSettings({ parallaxMotion: v })}
              />
              <ToggleRow
                label="Pinned shortcuts"
                checked={settings.pinnedShortcuts}
                onChange={(v) => onUpdateSettings({ pinnedShortcuts: v })}
              />
              <ToggleRow
                label="Continue exploring"
                checked={settings.continueExploring}
                onChange={(v) => onUpdateSettings({ continueExploring: v })}
              />
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
