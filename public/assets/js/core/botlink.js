// Your private chat-bot link (Phase 8). The server stores only a hash of the URL token,
// so this browser keeps the token to show you the link. Lost it? Regenerate.
import { api } from './api.js';
import { ownerHeader } from './owner.js';

const KEY = 'overtier.botlink.v1';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function readLocal() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}

export const botLink = {
  /** Token saved in this browser for the given link id, or null. */
  localToken(id) {
    const r = readLocal();
    return r && r.id === id && TOKEN.test(r.token) ? r.token : null;
  },
  url: (token, command) => `${location.origin}/api/cmd/${token}/${command}`,

  get: (acct) => api.send('GET', `/api/commands/link?puuid=${encodeURIComponent(acct.puuid)}`, null, ownerHeader()).then((r) => r.link),
  async create(acct, templates) {
    const r = await api.send('POST', '/api/commands/link', { puuid: acct.puuid, region: acct.region, platform: acct.platform, templates }, ownerHeader());
    localStorage.setItem(KEY, JSON.stringify({ id: r.id, token: r.token }));
    return r;
  },
  save: (id, templates) => api.send('PUT', `/api/commands/link/${id}`, { templates }, ownerHeader()),
  async regenerate(id) {
    const r = await api.send('POST', `/api/commands/link/${id}/regenerate`, null, ownerHeader());
    localStorage.setItem(KEY, JSON.stringify({ id, token: r.token }));
    return r.token;
  },
  async revoke(id) {
    await api.send('DELETE', `/api/commands/link/${id}`, null, ownerHeader());
    localStorage.removeItem(KEY);
  },
};
