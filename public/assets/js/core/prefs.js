// Appearance preferences saved in this browser (accent colour, motion).
// Account-level settings move to the database in a later phase.

const KEY = 'overtier.prefs.v1';

export const ACCENTS = [
  { id: 'volt', name: 'Volt', hex: '#c8f04a' },
  { id: 'ion', name: 'Ion', hex: '#5ce1f2' },
  { id: 'ember', name: 'Ember', hex: '#ff8a3d' },
  { id: 'orchid', name: 'Orchid', hex: '#d78bff' },
  { id: 'signal', name: 'Signal', hex: '#ff5d73' },
  { id: 'frost', name: 'Frost', hex: '#e6ebf3' },
];

/** How often the dashboard refreshes (seconds). The server shares results for 60 s. */
export const REFRESH_OPTIONS = [30, 60, 120];

const DEFAULTS = { accent: ACCENTS[0].hex, motion: 'system', refresh: 60 };
const listeners = new Set();

function read() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

let state = sanitize(read());

function sanitize(p) {
  return {
    accent: /^#[0-9a-f]{6}$/i.test(p.accent) ? p.accent.toLowerCase() : DEFAULTS.accent,
    motion: ['system', 'reduced', 'full'].includes(p.motion) ? p.motion : DEFAULTS.motion,
    refresh: REFRESH_OPTIONS.includes(Number(p.refresh)) ? Number(p.refresh) : DEFAULTS.refresh,
  };
}

/** Pick black or white text for good contrast on a background colour. */
export function inkFor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? '#0b0d12' : '#ffffff';
}

export function applyPrefs(p = state) {
  const root = document.documentElement;
  root.style.setProperty('--accent', p.accent);
  root.style.setProperty('--accent-ink', inkFor(p.accent));
  root.dataset.motion = p.motion;
}

export const prefs = {
  get: () => ({ ...state }),
  set(patch) {
    state = sanitize({ ...state, ...patch });
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
    applyPrefs(state);
    listeners.forEach((fn) => fn(state));
  },
  reset() { this.set({ accent: DEFAULTS.accent, motion: DEFAULTS.motion }); },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

/** True when animations should be minimised (setting or OS preference). */
export function prefersReducedMotion() {
  if (state.motion === 'reduced') return true;
  if (state.motion === 'full') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
