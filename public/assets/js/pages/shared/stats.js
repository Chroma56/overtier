// ─────────────────────────────────────────────────────────────────────────────
// Statistics maths. Pure functions: no network, no DOM.
// Shared by the website, and (from Phase 7) by the Worker for sessions and chat
// commands, so every number on stream is calculated exactly the same way.
//
// Rules:
//  • Ratios use TOTALS (sum of kills ÷ sum of deaths), never an average of ratios.
//  • Missing data gives null ("—" on screen). We never invent a value.
//  • Duplicate match ids are counted once. Incomplete matches (remakes) are skipped.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * K/D ratio.
 * 0 deaths with kills → the kill count is shown as the ratio and `perfect` is true.
 * 0 kills and 0 deaths → null (nothing to show).
 * @returns {{value:number|null, perfect:boolean}}
 */
export function kdRatio(kills, deaths) {
  const k = toCount(kills);
  const d = toCount(deaths);
  if (k === null || d === null) return { value: null, perfect: false };
  if (d === 0) return k === 0 ? { value: null, perfect: false } : { value: k, perfect: true };
  return { value: k / d, perfect: false };
}

/** Headshot % of all body-part hits. null when no shots were recorded. */
export function headshotPct(head, body, leg) {
  const h = toCount(head), b = toCount(body), l = toCount(leg);
  if (h === null || b === null || l === null) return null;
  const total = h + b + l;
  return total === 0 ? null : (h / total) * 100;
}

/** Win % of games played (draws count as games). null when no games. */
export function winRate(wins, games) {
  const w = toCount(wins), g = toCount(games);
  if (w === null || !g) return null;
  return (w / g) * 100;
}

/** Remove duplicates (same matchId) and matches that didn't complete (remakes). */
export function cleanMatches(matches = []) {
  const seen = new Set();
  const out = [];
  for (const m of matches) {
    if (!m || typeof m.matchId !== 'string' || seen.has(m.matchId)) continue;
    if (m.completed === false) continue;
    if (!['win', 'loss', 'draw'].includes(m.result)) continue;
    seen.add(m.matchId);
    out.push(m);
  }
  return out;
}

/**
 * Aggregate a list of matches (see MatchSummary in worker/src/providers/stats-provider.js).
 * Returns totals and derived stats; every derived stat may be null when data is missing.
 */
export function aggregateMatches(matches = []) {
  const list = cleanMatches(matches);
  const t = { games: list.length, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, score: 0, rounds: 0, head: 0, body: 0, leg: 0 };
  const agents = new Map();
  let best = null;

  for (const m of list) {
    t[m.result === 'win' ? 'wins' : m.result === 'loss' ? 'losses' : 'draws']++;
    t.kills += m.kills | 0;
    t.deaths += m.deaths | 0;
    t.assists += m.assists | 0;
    t.score += m.score | 0;
    const rounds = (m.roundsWon | 0) + (m.roundsLost | 0);
    t.rounds += rounds;
    t.head += m.headshots | 0;
    t.body += m.bodyshots | 0;
    t.leg += m.legshots | 0;

    const acs = rounds > 0 ? (m.score | 0) / rounds : null;
    if (acs !== null && (!best || acs > best.acs)) best = { matchId: m.matchId, acs, agent: m.agent, map: m.map, kills: m.kills, deaths: m.deaths, assists: m.assists };

    if (m.agent) {
      const a = agents.get(m.agent) ?? { agent: m.agent, games: 0, wins: 0, kills: 0, deaths: 0 };
      a.games++;
      if (m.result === 'win') a.wins++;
      a.kills += m.kills | 0;
      a.deaths += m.deaths | 0;
      agents.set(m.agent, a);
    }
  }

  const topAgents = [...agents.values()]
    .sort((a, b) => b.games - a.games || b.wins - a.wins || a.agent.localeCompare(b.agent))
    .map((a) => ({ ...a, winRate: winRate(a.wins, a.games), kd: kdRatio(a.kills, a.deaths) }));

  return {
    ...t,
    winRate: winRate(t.wins, t.games),
    kd: kdRatio(t.kills, t.deaths),
    headshotPct: headshotPct(t.head, t.body, t.leg),
    acs: t.rounds > 0 ? t.score / t.rounds : null,
    bestMatch: best,
    topAgents,
  };
}

/**
 * Sum of RR changes for the given match ids, using RR history entries.
 * `complete` is false if any match had no RR record — the UI then shows the
 * total as partial rather than pretending it's exact.
 */
export function netRR(matchIds, history = []) {
  const byId = new Map(history.filter((h) => h?.matchId).map((h) => [h.matchId, h]));
  let total = 0, known = 0;
  for (const id of new Set(matchIds)) {
    const change = byId.get(id)?.change;
    if (Number.isFinite(change)) { total += change; known++; }
  }
  const count = new Set(matchIds).size;
  return { value: known ? total : null, complete: known === count, known, count };
}

/**
 * Position on the visible ranked ladder, used only to draw the progression graph.
 * Iron 1 floor = 0, each tier = 100 RR. Immortal and above show RR counted from the
 * Immortal 1 floor, so they share one band. This uses only the visible rank and RR;
 * it is NOT hidden MMR.
 */
export const IMMORTAL_TIER = 24;
export function ladderPosition(tier, rr) {
  if (!Number.isFinite(tier) || tier < 3) return null;
  const r = Number.isFinite(rr) ? rr : 0;
  return tier >= IMMORTAL_TIER ? (IMMORTAL_TIER - 3) * 100 + r : (tier - 3) * 100 + r;
}

/** "+21", "−14", "0". Uses a real minus sign for readability. */
export function signed(n, digits = 0) {
  if (!Number.isFinite(n)) return '—';
  const v = n.toFixed(digits);
  if (Number(v) === 0) return (0).toFixed(digits);
  return n > 0 ? `+${v}` : `−${v.replace('-', '')}`;
}

function toCount(v) {
  return Number.isFinite(v) && v >= 0 ? v : null;
}
