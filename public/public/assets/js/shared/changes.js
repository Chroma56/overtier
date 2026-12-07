// ─────────────────────────────────────────────────────────────────────────────
// Change detection: what happened between two VERIFIED snapshots of a player.
// Used by the dashboard now and by OBS overlays in Phase 6 (which persist the last
// match id they showed, so an OBS refresh never replays an old animation).
//
// Rules:
//  • The first snapshot is only a baseline: it never produces events.
//  • Stale (last-known) data is never compared: only fresh data can create events.
//  • A match counts as new only if its id wasn't seen AND it is newer than
//    everything seen before (older matches drifting into a list are ignored).
//  • Results/RR come straight from the data. Missing values stay null.
// ─────────────────────────────────────────────────────────────────────────────

import { signed } from './stats.js';
import { tierName } from './ranks.js';

const MAX_MATCH_EVENTS = 3;

/**
 * @param {object|null} prev  previous DashboardData (fresh)
 * @param {object|null} next  new DashboardData (fresh)
 * @returns {Array<object>} events, oldest first
 */
export function detectChanges(prev, next) {
  if (!prev || !next || prev.stale || next.stale) return [];
  if (!sameAccount(prev, next)) return [];

  const events = [];

  // ── New matches ──
  const prevMatches = prev.matches ?? [];
  const prevHistory = prev.history ?? [];
  const hadData = prevMatches.length > 0 || prevHistory.length > 0;
  if (hadData) {
    const seen = new Set([...prevMatches.map((m) => m.matchId), ...prevHistory.map((h) => h.matchId)]);
    // Compare against the newest match START seen before (not its RR-update time):
    // a new match always starts after the previous one started.
    const latestSeen = Math.max(...prevMatches.map((m) => Date.parse(m.startedAt) || 0), 0)
      || Math.max(...prevHistory.map((h) => Date.parse(h.date) || 0), 0);

    const matchById = new Map((next.matches ?? []).map((m) => [m.matchId, m]));
    const histById = new Map((next.history ?? []).map((h) => [h.matchId, h]));
    // A match's time = the LATER of its start time and its RR-update time, so a match
    // that started before the previous RR update was recorded still counts as new.
    const candidates = new Map();
    const note = (id, t) => candidates.set(id, Math.max(candidates.get(id) ?? 0, t || 0));
    for (const m of next.matches ?? []) note(m.matchId, Date.parse(m.startedAt));
    for (const h of next.history ?? []) note(h.matchId, Date.parse(h.date));

    const fresh = [...candidates.entries()]
      .filter(([id, t]) => !seen.has(id) && t > latestSeen)
      .sort((a, b) => a[1] - b[1])
      .slice(-MAX_MATCH_EVENTS);

    for (const [id] of fresh) {
      const m = matchById.get(id);
      const h = histById.get(id);
      events.push({
        type: 'match',
        matchId: id,
        result: m?.result ?? null,                 // null if match details not available yet
        rrChange: Number.isFinite(h?.change) ? h.change : Number.isFinite(m?.rrChange) ? m.rrChange : null,
        map: m?.map ?? null,
        agent: m?.agent ?? null,
        kills: m?.kills ?? null, deaths: m?.deaths ?? null, assists: m?.assists ?? null,
      });
    }
  }

  // ── Rank changes ──
  const a = prev.rank, b = next.rank;
  if (a && b && Number.isFinite(a.tier) && Number.isFinite(b.tier)) {
    const fromName = a.tierName ?? tierName(a.tier);
    const toName = b.tierName ?? tierName(b.tier);
    if (a.tier < 3 && b.tier >= 3) events.push({ type: 'placed', to: b.tier, toName });
    else if (a.tier >= 3 && b.tier > a.tier) events.push({ type: 'promotion', from: a.tier, to: b.tier, fromName, toName });
    else if (a.tier >= 3 && b.tier < a.tier && b.tier >= 3) events.push({ type: 'demotion', from: a.tier, to: b.tier, fromName, toName });
    else if (a.tier === b.tier && Number.isFinite(a.rr) && Number.isFinite(b.rr) && a.rr !== b.rr && !events.some((e) => e.type === 'match')) {
      // RR moved without a new match (e.g. a refund or penalty).
      events.push({ type: 'rr', delta: b.rr - a.rr });
    }

    const la = a.leaderboardRank, lb = b.leaderboardRank;
    if (Number.isFinite(la) && Number.isFinite(lb) && la !== lb) events.push({ type: 'leaderboard', from: la, to: lb });
  }

  return events;
}

/** Plain-language text for an event (used by notifications and, later, overlays). */
export function describeEvent(e) {
  switch (e.type) {
    case 'match': {
      const title = { win: 'Victory', loss: 'Defeat', draw: 'Draw' }[e.result] ?? 'Match finished';
      const rr = Number.isFinite(e.rrChange) ? ` ${signed(e.rrChange)} RR` : '';
      const where = [e.agent, e.map].filter(Boolean).join(' on ');
      const kda = Number.isFinite(e.kills) ? ` · ${e.kills}/${e.deaths}/${e.assists}` : '';
      return { tone: e.result === 'win' ? 'success' : e.result === 'loss' ? 'warning' : 'info', title: title + rr, message: where + kda };
    }
    case 'promotion': return { tone: 'success', title: 'Rank up!', message: `${e.fromName} → ${e.toName}` };
    case 'demotion': return { tone: 'warning', title: 'Rank down', message: `${e.fromName} → ${e.toName}` };
    case 'placed': return { tone: 'success', title: 'Ranked!', message: `Placed into ${e.toName}` };
    case 'rr': return { tone: 'info', title: `RR updated ${signed(e.delta)}`, message: 'Your RR changed without a new match (for example a refund).' };
    case 'leaderboard': return { tone: e.to < e.from ? 'success' : 'info', title: 'Leaderboard update', message: `#${e.from} → #${e.to}` };
    default: return { tone: 'info', title: 'Update', message: '' };
  }
}

function sameAccount(a, b) {
  const x = a.account, y = b.account;
  if (!x || !y) return false;
  return String(x.name).toLowerCase() === String(y.name).toLowerCase()
    && String(x.tag).toLowerCase() === String(y.tag).toLowerCase()
    && x.region === y.region;
}
