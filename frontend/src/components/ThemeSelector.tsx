import React, { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { THEME_PRESETS, type ThemeId } from '../theme/themes';

interface ThemeSelectorProps {
  theme: ThemeId;
  onChange: (theme: ThemeId) => void;
  compact?: boolean;
}

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({
  theme,
  onChange,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const active = THEME_PRESETS.find((t) => t.id === theme) ?? THEME_PRESETS[0];

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (open && ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Change appearance theme"
        className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-xs backdrop-blur-md transition hover:border-indigo-400"
      >
        <span
          className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25 shadow-inner"
          style={{ background: active.swatch }}
        />
        {!compact && <span className="hidden sm:inline">{active.name}</span>}
        <Palette className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-40 w-64 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-2xl backdrop-blur-xl">
          <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Appearance Theme
          </div>
          <div className="space-y-1">
            {THEME_PRESETS.map((preset) => {
              const isSelected = preset.id === theme;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onChange(preset.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                    isSelected
                      ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                      : 'text-[var(--text-primary)] hover:bg-slate-500/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-5 w-5 shrink-0 rounded-lg border border-slate-400/30 shadow-xs"
                      style={{ background: preset.swatch }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <span>{preset.name}</span>
                        <span className="rounded bg-slate-500/15 px-1.5 py-0.2 text-[9px] font-medium uppercase text-[var(--text-secondary)]">
                          {preset.mode}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-[var(--text-secondary)]">
                        {preset.description}
                      </div>
                    </div>
                  </div>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-indigo-500" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
