export type WallpaperId =
  | 'silk'
  | 'borealis'
  | 'liquid'
  | 'glow'
  | 'aurora'
  | 'peaks'
  | 'dunes'
  | 'ocean'
  | 'nebula'
  | 'daylight';

export interface WallpaperPreset {
  id: WallpaperId;
  name: string;
  row: 1 | 2 | 3 | 0;
  isLive: boolean;
  mode: 'dark' | 'light';
  thumbnail: string;
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  // Row 1: Live Animated Wallpapers
  {
    id: 'silk',
    name: 'Silk',
    row: 1,
    isLive: true,
    mode: 'dark',
    thumbnail:
      'radial-gradient(circle at 25% 30%, rgba(129, 140, 248, 0.75), transparent 55%), radial-gradient(circle at 80% 70%, rgba(245, 158, 11, 0.45), transparent 55%), linear-gradient(135deg, #0b0f1e 0%, #1e1b4b 55%, #090d16 100%)',
  },
  {
    id: 'borealis',
    name: 'Borealis',
    row: 1,
    isLive: true,
    mode: 'dark',
    thumbnail:
      'radial-gradient(ellipse at 30% 25%, rgba(16, 185, 129, 0.6), transparent 60%), radial-gradient(ellipse at 75% 70%, rgba(6, 182, 212, 0.5), transparent 60%), linear-gradient(155deg, #041418 0%, #06282e 50%, #090d16 100%)',
  },
  {
    id: 'liquid',
    name: 'Liquid',
    row: 1,
    isLive: true,
    mode: 'dark',
    thumbnail:
      'radial-gradient(circle at 30% 65%, rgba(99, 102, 241, 0.7), transparent 55%), radial-gradient(circle at 75% 25%, rgba(168, 85, 247, 0.65), transparent 55%), linear-gradient(145deg, #090d16 0%, #17153b 55%, #0b0f1e 100%)',
  },
  // Row 2: Atmospheric Gradients
  {
    id: 'glow',
    name: 'Glow',
    row: 2,
    isLive: false,
    mode: 'dark',
    thumbnail:
      'radial-gradient(ellipse 80% 55% at 50% 0%, rgba(99, 102, 241, 0.55), transparent 70%), radial-gradient(circle at 50% 10%, rgba(245, 158, 11, 0.25), transparent 50%), #090d16',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    row: 2,
    isLive: false,
    mode: 'dark',
    thumbnail:
      'linear-gradient(160deg, #1e1b4b 0%, #3b0764 42%, #0f172a 78%, #090d16 100%)',
  },
  {
    id: 'peaks',
    name: 'Peaks',
    row: 2,
    isLive: false,
    mode: 'dark',
    thumbnail:
      'linear-gradient(170deg, #31102f 0%, #1e1b4b 48%, #0f172a 82%, #090d16 100%)',
  },
  // Row 3: Scenery & Space
  {
    id: 'dunes',
    name: 'Dunes',
    row: 3,
    isLive: false,
    mode: 'dark',
    thumbnail:
      'radial-gradient(ellipse at 70% 20%, rgba(245, 158, 11, 0.45), transparent 60%), linear-gradient(165deg, #1c1917 0%, #451a03 45%, #0f172a 100%)',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    row: 3,
    isLive: false,
    mode: 'dark',
    thumbnail:
      'radial-gradient(ellipse at 50% 15%, rgba(56, 189, 248, 0.38), transparent 65%), linear-gradient(175deg, #0c4a6e 0%, #0f172a 55%, #020617 100%)',
  },
  {
    id: 'nebula',
    name: 'Nebula',
    row: 3,
    isLive: false,
    mode: 'dark',
    thumbnail:
      'radial-gradient(circle at 25% 25%, rgba(139, 92, 246, 0.55), transparent 55%), radial-gradient(circle at 75% 75%, rgba(79, 70, 229, 0.4), transparent 55%), #060813',
  },
  // Light preset
  {
    id: 'daylight',
    name: 'Daylight',
    row: 0,
    isLive: false,
    mode: 'light',
    thumbnail:
      'radial-gradient(ellipse 80% 50% at 50% 0%, rgba(99, 102, 241, 0.22), transparent 70%), #f8fafc',
  },
];

export interface CustomPicture {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: number;
}

export interface CustomizeSettings {
  wallpaper: string; // WallpaperId or `custom:<id>`
  animatedWallpaper: boolean;
  parallaxMotion: boolean;
  pinnedShortcuts: boolean;
  continueExploring: boolean;
}

export interface PinnedShortcut {
  id: string;
  kind: 'document' | 'collection' | 'query';
  label: string;
  target: string; // doc id, collection name, or query string
}

const CUSTOMIZE_KEY = 'luminary-customize-v1';
const SHORTCUTS_KEY = 'luminary-pinned-shortcuts-v1';

export const DEFAULT_CUSTOMIZE: CustomizeSettings = {
  wallpaper: 'silk',
  animatedWallpaper: true,
  parallaxMotion: true,
  pinnedShortcuts: true,
  continueExploring: true,
};

export function loadCustomizeSettings(): CustomizeSettings {
  try {
    const raw = localStorage.getItem(CUSTOMIZE_KEY);
    if (!raw) return DEFAULT_CUSTOMIZE;
    return { ...DEFAULT_CUSTOMIZE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CUSTOMIZE;
  }
}

export function saveCustomizeSettings(settings: CustomizeSettings): void {
  localStorage.setItem(CUSTOMIZE_KEY, JSON.stringify(settings));
}

export function applyWallpaperTheme(wallpaper: string): void {
  const preset = WALLPAPER_PRESETS.find((w) => w.id === wallpaper);
  const mode = preset?.mode ?? 'dark';
  const root = document.documentElement;
  root.setAttribute('data-theme', mode === 'light' ? 'daylight' : 'obsidian');
  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function loadPinnedShortcuts(): PinnedShortcut[] {
  try {
    const raw = localStorage.getItem(SHORTCUTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePinnedShortcuts(shortcuts: PinnedShortcut[]): void {
  localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(shortcuts));
}

// Lightweight IndexedDB store for custom user wallpaper images
const IDB_NAME = 'luminary-wallpapers';
const IDB_STORE = 'pictures';

function openPicturesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listCustomPictures(): Promise<CustomPicture[]> {
  try {
    const db = await openPicturesDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve((req.result as CustomPicture[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomPicture(pic: CustomPicture): Promise<void> {
  const db = await openPicturesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(pic);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteCustomPicture(id: string): Promise<void> {
  const db = await openPicturesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
