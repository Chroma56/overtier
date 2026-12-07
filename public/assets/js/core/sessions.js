// Stream session API (Phase 7). Every call proves ownership with this browser's owner key.
import { api } from './api.js';
import { ownerHeader } from './owner.js';

const q = (a) => `puuid=${encodeURIComponent(a.puuid)}&region=${encodeURIComponent(a.region)}&platform=${encodeURIComponent(a.platform)}`;
const body = (a) => ({ puuid: a.puuid, region: a.region, platform: a.platform });

// Note: GET requests through api.get can't carry headers, so these use send('GET').
export const sessions = {
  /** @returns {Promise<object|null>} active session summary, or null */
  active: (acct) => api.send('GET', `/api/sessions/active?${q(acct)}`, null, ownerHeader()).then((r) => r.active),
  start: (acct) => api.send('POST', '/api/sessions/start', body(acct), ownerHeader()).then((r) => r.active),
  end: (sessionId) => api.send('POST', '/api/sessions/end', { sessionId }, ownerHeader()).then((r) => r.ended),
  reset: (acct) => api.send('POST', '/api/sessions/reset', body(acct), ownerHeader()).then((r) => r.active),
  history: (acct) => api.send('GET', `/api/sessions/history?puuid=${encodeURIComponent(acct.puuid)}`, null, ownerHeader()).then((r) => r.sessions),
  remove: (id) => api.send('DELETE', `/api/sessions/${id}`, null, ownerHeader()),
};
