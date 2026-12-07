// ─────────────────────────────────────────────────────────────────────────────
// Stream sessions. Pure functions shared by the Worker (which stores sessions)
// and the website. Builds on shared/stats.js, so every number is computed the
// same way as the dashboard.
//
// Rules:
//  • A match counts if it is a completed competitive match that STARTED at or
//    after the moment the session was started. Remakes (0 rounds) are skipped.
//  • Duplicates are impossible (match id is part of the stored key) and are also
//    ignored by aggregateMatches.
//  • Net RR = sum of each match's real RR change, so promotions/demotions are
//    handled. If any change is unknown, the total is marked partial, never guessed.
// ─────────────────────────────────────────────────────────────────────────────

import { aggregateMatches, cleanMatches } from './stats.js';
import { tierName } from './ranks.js';

export function isSessionMatch(m, sessionStartIso) {
  if (!m || m.completed === false) return false;
  if ((m.roundsWon ?? 0) + (m.roundsLost ?? 0) === 0) return false; // remake / abandoned
  const t = Date.parse(m.startedAt);
  const s = Date.parse(sessionStartIso);
  return Number.isFinite(t) && Number.isFinite(s) && t >= s;
}

const rank = (tier, rr) => (Number.isFinite(tier) ? { tier, tierName: tierName(tier), rr: Number.isFinite(rr) ? rr : null } : null);

/**
 * @param {object} s        stored session { id, started_at, ended_at, start_tier, start_rr, end_tier, end_rr }
 * @param {object[]} rows   session matches in MatchSummary shape (+ rrChange)
 * @param {{tier:number, rr:number}|null} current  live rank (active sessions)
 */
export function summariseSession(s, rawRows, current = null) {
  const rows = cleanMatches(rawRows); // drop duplicates/incomplete before ANY total (RR included)
  const agg = aggregateMatches(rows);
  const known = rows.map((r) => r.rrChange).filter(Number.isFinite);
  const ended = Boolean(s.ended_at);
  const nowRank = ended ? rank(s.end_tier, s.end_rr) : current ? rank(current.tier, current.rr) : null;
  const durationMs = (ended ? Date.parse(s.ended_at) : Date.now()) - Date.parse(s.started_at);

  return {
    id: s.id,
    active: !ended,
    startedAt: s.started_at,
    endedAt: s.ended_at ?? null,
    durationMs: Number.isFinite(durationMs) ? Math.max(0, durationMs) : null,
    start: rank(s.start_tier, s.start_rr),
    now: nowRank,
    games: agg.games,
    wins: agg.wins,
    losses: agg.losses,
    draws: agg.draws,
    winRate: agg.winRate,
    kills: agg.kills,
    deaths: agg.deaths,
    assists: agg.assists,
    kd: agg.kd,
    hs: agg.headshotPct,
    acs: agg.acs,
    netRR: {
      value: rows.length === 0 ? 0 : known.length ? known.reduce((a, b) => a + b, 0) : null,
      complete: known.length === rows.length,
    },
    bestMatch: agg.bestMatch,
    topAgent: agg.topAgents[0] ? { name: agg.topAgents[0].agent, games: agg.topAgents[0].games } : null,
    matches: rows
      .slice()
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
      .map((r) => ({
        matchId: r.matchId, startedAt: r.startedAt, result: r.result, map: r.map, mapId: r.mapId, agent: r.agent, agentId: r.agentId,
        kills: r.kills, deaths: r.deaths, assists: r.assists, roundsWon: r.roundsWon, roundsLost: r.roundsLost, rrChange: r.rrChange,
      })),
  };
}
