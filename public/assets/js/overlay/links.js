// OBS overlay links for saved presets.
// The server keeps only hashes of the secrets; this browser keeps the link and its
// edit key (needed to update, regenerate or revoke). Phase 9 moves ownership to your account.

import { api } from '../core/api.js';
import { account } from '../core/account.js';
import { ownerHeader } from '../core/owner.js';

const KEY = 'overtier.links.v1';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const UUID = /^[0-9a-f-]{36}$/i;

function readAll() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}');
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}
const writeAll = (o) => localStorage.setItem(KEY, JSON.stringify(o));

function player() {
  const a = account.get();
  return a ? { puuid: a.puuid, region: a.region, platform: a.platform, consentAt: a.consentAt } : null;
}

export const links = {
  /** @returns {{id, token, editKey, createdAt}|null} link record for a preset */
  get(presetId) {
    const r = readAll()[presetId];
    return r && UUID.test(r.id) && TOKEN.test(r.token) && TOKEN.test(r.editKey) ? r : null;
  },
  url(rec) {
    return `${location.origin}/overlay/${rec.token}`;
  },

  async create(presetId, config) {
    const p = player();
    if (!p) throw Object.assign(new Error('Connect your account first.'), { code: 'no_account' });
    // The owner header lets this overlay show your live session (Phase 7).
    const res = await api.send('POST', '/api/overlays', { config, player: p }, ownerHeader());
    const rec = { id: res.id, token: res.token, editKey: res.editKey, createdAt: new Date().toISOString() };
    const all = readAll();
    all[presetId] = rec;
    writeAll(all);
    return rec;
  },

  /** Push the latest design (and connected account) to the live link. */
  async update(presetId, config) {
    const rec = this.get(presetId);
    if (!rec) return false;
    await api.send('PUT', `/api/overlays/${rec.id}`, { config, player: player() ?? undefined }, { 'X-Edit-Key': rec.editKey, ...ownerHeader() });
    return true;
  },

  /** New secret URL. The old URL stops working immediately. */
  async regenerate(presetId) {
    const rec = this.get(presetId);
    if (!rec) return null;
    const res = await api.send('POST', `/api/overlays/${rec.id}/regenerate`, null, { 'X-Edit-Key': rec.editKey });
    const all = readAll();
    all[presetId] = { ...rec, token: res.token };
    writeAll(all);
    return all[presetId];
  },

  /** Revoke: the link stops working and is deleted from the server. */
  async revoke(presetId) {
    const rec = this.get(presetId);
    if (!rec) return;
    try {
      await api.send('DELETE', `/api/overlays/${rec.id}`, null, { 'X-Edit-Key': rec.editKey });
    } catch (err) {
      if (err.code !== 'overlay_not_found') throw err; // already gone is fine
    }
    const all = readAll();
    delete all[presetId];
    writeAll(all);
  },
};
