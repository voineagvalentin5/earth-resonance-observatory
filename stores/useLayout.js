import { create } from 'zustand';

export const PANEL_META = {
  status: { title: 'Planet Status Dashboard', pill: 'NOAA' },
  time: { title: 'Time Axis Control', pill: 'UTC' },
  swx: { title: 'Space Weather Status', pill: 'Live' },
  spec2d: { title: 'Frequency Spectrogram (2D)', pill: 'SOS-70' },
  landscape: { title: 'Frequency Landscape (3D)', pill: 'SOS-70' },
  context: { title: 'Synchronized Context', pill: 'Window' },
  flares: { title: 'Daily GOES Flares', pill: 'GOES' },
  timeline: { title: 'Event Timeline', pill: 'Flares' },
  history: { title: 'Readings History', pill: '90-day' },
  overlays: { title: 'Globe telemetry', pill: 'Cards' },
};

export const PANEL_KEYS = Object.keys(PANEL_META);
const STORAGE_KEY = 'ero-layout-v1';

const emptyMinimized = () => Object.fromEntries(PANEL_KEYS.map((k) => [k, false]));

function readStored() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const minimized = emptyMinimized();
    for (const key of PANEL_KEYS) minimized[key] = !!parsed.minimized?.[key];
    return {
      hudMode: parsed.hudMode === 'minimal' ? 'minimal' : 'full',
      minimized,
    };
  } catch {
    return null;
  }
}

function writeStored(state) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
      hudMode: state.hudMode,
      minimized: state.minimized,
    }));
  } catch {
    /* private mode / quota */
  }
}

export const useLayout = create((set, get) => ({
  hydrated: false,
  hudMode: 'full',
  minimized: emptyMinimized(),
  hydrate: () => {
    const stored = readStored();
    set({
      hydrated: true,
      hudMode: stored?.hudMode || 'full',
      minimized: stored?.minimized || emptyMinimized(),
    });
  },
  setHudMode: (hudMode) => {
    const next = { ...get(), hudMode: hudMode === 'minimal' ? 'minimal' : 'full' };
    set({ hudMode: next.hudMode });
    writeStored(next);
  },
  toggleHudMode: () => {
    get().setHudMode(get().hudMode === 'minimal' ? 'full' : 'minimal');
  },
  setMinimized: (key, value) => {
    if (!PANEL_META[key]) return;
    const minimized = { ...get().minimized, [key]: !!value };
    const next = { ...get(), minimized };
    set({ minimized });
    writeStored(next);
  },
  toggleMinimized: (key) => {
    get().setMinimized(key, !get().minimized[key]);
  },
  expandAll: () => {
    const minimized = emptyMinimized();
    const next = { ...get(), minimized, hudMode: 'full' };
    set({ minimized, hudMode: 'full' });
    writeStored(next);
  },
}));

export function isPanelMinimized(minimized, key) {
  return !!minimized?.[key];
}
