// Sign in with Twitch (Phase 8). The session lives in a secure HttpOnly cookie that
// JavaScript can't read; this module only asks the server who you are.
import { api } from './api.js';
import { ownerHeader } from './owner.js';

let mePromise = null;

export const auth = {
  /** @returns {Promise<{configured:boolean, user: {login, displayName, avatar}|null}>} */
  me(force = false) {
    if (force || !mePromise) mePromise = api.get('/api/auth/me').catch(() => ({ configured: false, user: null }));
    return mePromise;
  },
  loginUrl: '/api/auth/twitch/login',
  /** Move this browser's sessions/overlays/bot link onto your account (after signing in). */
  adopt: () => api.send('POST', '/api/auth/adopt', null, ownerHeader()),
  async logout() {
    await api.send('POST', '/api/auth/logout');
    mePromise = null;
  },
  async deleteAccount() {
    await api.send('POST', '/api/auth/delete');
    mePromise = null;
  },
};
