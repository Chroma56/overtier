// Where pages get player statistics from.
//
// DashboardData (the one format every page and overlay reads):
// {
//   source: 'demo' | 'live',
//   fetchedAt: ISO time,
//   stale?: { since: ISO time, reason: errorCode }   ← set when showing last known data
//   account:  { name, tag, region, platform, level }
//   rank:     { tier, tierName, rr, lastChange, leaderboardRank }   (rr/lastChange may be null)
//   peak:     { tier, tierName, season } | null
//   season:   { short, wins, games } | null
//   history:  [{ matchId, date, tier, tierName, rr, change }]       oldest → newest
//   matches:  [MatchSummary]                                         newest → oldest
//   session:  { active, startedAt } | null
// }
//
// Phase 2: no account can be connected yet, so this returns demo data.
// Phase 3 replaces the body of loadDashboard() with a call to /api/player/…
// Nothing in the dashboard page needs to change.

import { demoDashboard } from '../data/demo.js';

/** Thrown with a code from core/errors.js. */
export class DataError extends Error {
  constructor(code, lastKnown = null) {
    super(code);
    this.code = code;
    this.lastKnown = lastKnown;
  }
}

/**
 * @param {{preview?: string}} opts  preview = a state to simulate (demo mode only)
 * @returns {Promise<object>} DashboardData
 */
export async function loadDashboard({ preview = 'demo' } = {}) {
  await new Promise((r) => setTimeout(r, 350)); // simulate network so loading states are visible

  switch (preview) {
    case 'loading':
      return new Promise(() => {}); // never resolves: shows the skeleton
    case 'no_account':
    case 'not_found':
    case 'no_rank':
    case 'invalid_key':
      throw new DataError(preview);
    case 'rate_limited':
    case 'upstream_down': {
      // Provider failed, but we still have last known data: show it marked as stale.
      const last = demoDashboard(Date.now() - 6 * 60 * 1000);
      throw new DataError(preview, { ...last, stale: { since: last.fetchedAt, reason: preview } });
    }
    default:
      return demoDashboard();
  }
}
