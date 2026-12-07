// Saved overlay designs ("presets"), kept in this browser for now.
// Phase 9 moves them into the database so they follow your account.

import { sanitizeConfig } from './model.js';

const KEY = 'overtier.presets.v1';
const DRAFT = 'overtier.studio.draft.v1';
const MAX = 40;

function readAll(templates) {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list)
      ? list.filter((p) => p && typeof p.id === 'string').map((p) => ({ id: p.id, updatedAt: p.updatedAt, config: sanitizeConfig(p.config, templates) }))
      : [];
  } catch {
    return [];
  }
}

function writeAll(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export const presets = {
  list: (templates) => readAll(templates).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
  get: (id, templates) => readAll(templates).find((p) => p.id === id) ?? null,
  /** Create (no id) or update (with id). Returns the saved preset. */
  save(config, templates, id = null) {
    const list = readAll(templates);
    const clean = sanitizeConfig(config, templates);
    const now = new Date().toISOString();
    if (id) {
      const i = list.findIndex((p) => p.id === id);
      if (i >= 0) { list[i] = { id, updatedAt: now, config: clean }; writeAll(list); return list[i]; }
    }
    if (list.length >= MAX) throw new Error(`You can save up to ${MAX} presets. Delete one first.`);
    const p = { id: crypto.randomUUID(), updatedAt: now, config: clean };
    list.push(p);
    writeAll(list);
    return p;
  },
  remove(id, templates) {
    writeAll(readAll(templates).filter((p) => p.id !== id));
  },
  // The design you're currently editing, auto-saved so a refresh never loses work.
  loadDraft(templates) {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) || 'null');
      return d ? { presetId: typeof d.presetId === 'string' ? d.presetId : null, config: sanitizeConfig(d.config, templates) } : null;
    } catch {
      return null;
    }
  },
  saveDraft(config, presetId) {
    try { localStorage.setItem(DRAFT, JSON.stringify({ presetId, config })); } catch { /* storage full */ }
  },
};
