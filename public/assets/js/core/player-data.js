// Where pages get player statistics from.
//
// DashboardData (the one format every page and overlay reads):
// {
//   source: 'demo' | 'live',
//   fetchedAt: ISO time,
//   stale?: { since: ISO time, reason: errorCode }   ← set when showing last known data
//   partial?: true                                    ← history or matches temporarily unavailable
//   account:  { name, tag, region, platform, level }
//   rank:     { tier, tierName, rr, lastChange, leaderboardRank, gamesNeededForRating }
//   peak:     { tier, tierName, season } | null
//   season:   { short, wins, games } | null
//   history:  [{ matchId, date, tier, tierName, rr, change }]       oldest → newest
//   matches:  [MatchSummary]                                         newest → oldest
//   session:  session summary from shared/session.js (summariseSession) | null
// }

import { demoDashboard } from '../data/demo.js';
import { api } from './api.js';
import { account } from './account.js';
import { sessions } from './sessions.js';

/** Thrown with a code from core/errors.js. `lastKnown` = data we can still show (stale). */
export class DataError extends Error {
  constructor(code, lastKnown = null, retryAfter = null) {
    super(code);
    this.code = code;
    this.lastKnown = lastKnown;
    this.retryAfter = retryAfter;
  }
}

const TEMPORARY = new Set(['network', 'timeout', 'upstream_down', 'rate_limited']);
const lastKnownKey = (puuid) => `overtier.lastknown.${puuid}`;

/**
 * @param {{preview?: string|null}} opts  preview = demo state to simulate; null = real data
 * @returns {Promise<object>} DashboardData
 */
export async function loadDashboard({ preview = null } = {}) {
  if (preview) return loadPreview(preview);

  const acct = account.get();
  if (!acct) throw new DataError('no_account');

  const q = new URLSearchParams({ puuid: acct.puuid, region: acct.region, platform: acct.platform });
  // The live session (if any) loads in parallel; if it fails, the dashboard still works.
  const sessionP = sessions.active(acct).catch(() => null);
  try {
    const data = { ...(await api.get(`/api/player/dashboard?${q}`)), session: await sessionP };
    if (!data.stale) {
      try { localStorage.setItem(lastKnownKey(acct.puuid), JSON.stringify(data)); } catch { /* storage full */ }
    }
    return data;
  } catch (err) {
    // Backend unreachable or provider trouble: fall back to the copy saved in this browser.
    if (TEMPORARY.has(err.code)) {
      const last = readLastKnown(acct.puuid);
      if (last) {
        const reason = err.code === 'timeout' ? 'network' : err.code;
        throw new DataError(reason, { ...last, stale: { since: last.fetchedAt, reason } }, err.retryAfter);
      }
    }
    throw new DataError(err.code ?? 'unknown', null, err.retryAfter);
  }
}

/** Resolve a Riot ID ("Name#TAG") to an account via our backend. */
export async function lookupAccount(riotId) {
  try {
    const { account: a } = await api.get(`/api/player/lookup?riotId=${encodeURIComponent(riotId)}`);
    return a;
  } catch (err) {
    throw new DataError(err.code ?? 'unknown');
  }
}

function readLastKnown(puuid) {
  try { return JSON.parse(localStorage.getItem(lastKnownKey(puuid)) || 'null'); } catch { return null; }
}

// ── Demo previews (clearly labelled in the UI) ────────────────────────────
async function loadPreview(preview) {
  await new Promise((r) => setTimeout(r, 350));
  switch (preview) {
    case 'loading':
      return new Promise(() => {});
    case 'no_account':
    case 'not_found':
    case 'no_rank':
    case 'invalid_key':
      throw new DataError(preview);
    case 'rate_limited':
    case 'upstream_down': {
      const last = demoDashboard(Date.now() - 6 * 60 * 1000);
      throw new DataError(preview, { ...last, stale: { since: last.fetchedAt, reason: preview } });
    }
    default:
      return demoDashboard();
  }
}
