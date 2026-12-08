export type ThemeId = 'obsidian' | 'nebula' | 'daylight' | 'frosted-mist';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  mode: 'dark' | 'light';
  description: string;
  swatch: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'obsidian',
    name: 'Obsidian',
    mode: 'dark',
    description: 'Deep slate with subtle indigo glow',
    swatch: 'radial-gradient(circle at 50% 0%, rgba(99,102,241,0.45), #090D16 75%)',
  },
  {
    id: 'nebula',
    name: 'Nebula',
    mode: 'dark',
    description: 'Midnight indigo-to-violet mesh',
    swatch: 'linear-gradient(135deg, #0B0F1E 0%, #13112B 50%, #312E81 100%)',
  },
  {
    id: 'daylight',
    name: 'Daylight',
    mode: 'light',
    description: 'Crisp off-white with soft sky aura',
    swatch: 'radial-gradient(circle at 50% 0%, rgba(99,102,241,0.22), #F8FAFC 75%)',
  },
  {
    id: 'frosted-mist',
    name: 'Frosted Mist',
    mode: 'light',
    description: 'Cool slate to lavender gradient',
    swatch: 'linear-gradient(135deg, #F1F5F9 0%, #EEF2FF 55%, #E0E7FF 100%)',
  },
];

const STORAGE_KEY = 'luminary-theme-preset';

export function getInitialTheme(): ThemeId {
  const saved = localStorage.getItem(STORAGE_KEY) as ThemeId | null;
  if (saved && THEME_PRESETS.some((t) => t.id === saved)) {
    return saved;
  }
  const legacy = localStorage.getItem('luminary-theme');
  return legacy === 'light' ? 'daylight' : 'obsidian';
}

export function applyTheme(themeId: ThemeId): void {
  const preset = THEME_PRESETS.find((t) => t.id === themeId) ?? THEME_PRESETS[0];
  const root = document.documentElement;
  root.setAttribute('data-theme', preset.id);
  if (preset.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  localStorage.setItem(STORAGE_KEY, preset.id);
  localStorage.setItem('luminary-theme', preset.mode);
}
