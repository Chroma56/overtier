// The connected VALORANT account, saved in this browser.
// (Moves to your Overtier account in the database once sign-in exists, Phase 8–9.)
// Only public game identifiers are stored: never passwords or tokens.

const KEY = 'overtier.account.v1';
const REGIONS = ['eu', 'na', 'ap', 'kr', 'br', 'latam'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const listeners = new Set();

function valid(a) {
  return a && UUID.test(a.puuid) && typeof a.name === 'string' && typeof a.tag === 'string'
    && REGIONS.includes(a.region) && ['pc', 'console'].includes(a.platform) && typeof a.consentAt === 'string';
}

export const account = {
  /** @returns {{puuid,name,tag,region,platform,consentAt}|null} */
  get() {
    try {
      const a = JSON.parse(localStorage.getItem(KEY) || 'null');
      return valid(a) ? a : null;
    } catch {
      return null;
    }
  },
  set(a) {
    if (!valid(a)) throw new Error('Invalid account details');
    const clean = { puuid: a.puuid, name: a.name, tag: a.tag, region: a.region, platform: a.platform, consentAt: a.consentAt };
    localStorage.setItem(KEY, JSON.stringify(clean));
    listeners.forEach((fn) => fn(clean));
  },
  clear() {
    localStorage.removeItem(KEY);
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('overtier.lastknown.')).forEach((k) => localStorage.removeItem(k));
    } catch { /* ignore */ }
    listeners.forEach((fn) => fn(null));
  },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
