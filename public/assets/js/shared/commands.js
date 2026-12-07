// ─────────────────────────────────────────────────────────────────────────────
// Twitch chat commands (Phase 8). Shared by the Command Centre (preview) and the
// Worker (the reply your chat bot posts), so the preview is exactly what chat sees.
// Pure functions: no network, no DOM.
// ─────────────────────────────────────────────────────────────────────────────

import { aggregateMatches, signed } from './stats.js';
import { tierName } from './ranks.js';

export const COMMANDS = {
  rank: { label: 'Current rank', text: '{riot_id} is {rank} · {rr} RR' },
  rr: { label: 'Rank rating', text: '{rr} RR ({last_change} last game)' },
  peak: { label: 'Peak rank', text: 'Peak rank: {peak} ({peak_season})' },
  wl: { label: 'Wins / losses', text: 'This act: {wins}W {losses}L ({winrate} win rate)' },
  kd: { label: 'K/D', text: 'K/D {kd} over the last {recent_games} games' },
  hs: { label: 'Headshot %', text: 'Headshot rate {hs} over the last {recent_games} games' },
  winrate: { label: 'Win rate', text: 'Win rate this act: {winrate} ({wins}W {losses}L)' },
  lastgame: { label: 'Last game', text: 'Last game: {last_result} {last_score} on {last_map} as {last_agent} · {last_kda} · {last_rr} RR' },
  session: { label: 'Session', text: '{session_summary}' },
  rankup: { label: 'Rank up progress', text: '{rankup_summary}' },
};
export const COMMAND_IDS = Object.keys(COMMANDS);

/** Placeholders you can use in replies (shown in the Command Centre). */
export const PLACEHOLDERS = {
  riot_id: 'Riot ID (Name#TAG)', name: 'Riot name', rank: 'Current rank', rr: 'Current RR', last_change: 'RR change last game',
  peak: 'Peak rank', peak_season: 'Season of peak', wins: 'Act wins', losses: 'Act losses', winrate: 'Act win rate',
  kd: 'K/D (recent games)', hs: 'Headshot % (recent)', acs: 'Average combat score (recent)', recent_games: 'Number of recent games',
  last_result: 'Victory / Defeat / Draw', last_score: 'Last score (13–9)', last_map: 'Last map', last_agent: 'Last agent',
  last_kda: 'Last K/D/A', last_rr: 'RR change last game',
  session_wl: 'Session W/L', session_rr: 'Session net RR', session_kd: 'Session K/D', session_games: 'Session games',
  session_summary: 'Full session line (or "no session")', next_rank: 'Next rank', rr_to_next: 'RR to next rank',
  rankup_summary: 'Full rank-up line', leaderboard: 'Leaderboard position',
};

const MAX_TEMPLATE = 300;
const MAX_REPLY = 380; // StreamElements truncates at 400 bytes; Nightbot at 400 characters

/** Clean templates from the browser/database: known commands only, short, single line. */
export function sanitizeTemplates(raw) {
  const out = {};
  for (const id of COMMAND_IDS) {
    const r = raw?.[id];
    const text = typeof r?.text === 'string' ? r.text.replace(/[\r\n\t]+/g, ' ').slice(0, MAX_TEMPLATE) : COMMANDS[id].text;
    out[id] = { text: text.trim() || COMMANDS[id].text, enabled: r?.enabled !== false };
  }
  return out;
}

const dash = '—';
const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : dash);
const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : dash);

/**
 * Values for every placeholder, from DashboardData (+ session summary). Unknown → "—".
 */
export function buildCommandValues(d) {
  if (!d) return {};
  const agg = aggregateMatches(d.matches ?? []);
  const last = d.matches?.[0];
  const rrById = new Map((d.history ?? []).map((h) => [h.matchId, h.change]));
  const lastRR = last ? rrById.get(last.matchId) ?? last.rrChange : null;
  const tier = d.rank?.tier;
  const rr = d.rank?.rr;
  const ranked = Number.isFinite(tier) && tier >= 3;
  const s = d.session;
  const sessionLine = s
    ? `Session: ${s.wins}W ${s.losses}L${s.draws ? ` ${s.draws}D` : ''} · ${Number.isFinite(s.netRR?.value) ? `${signed(s.netRR.value)} RR` : 'RR unknown'} · K/D ${n2(s.kd?.value)} (${s.games} ${s.games === 1 ? 'game' : 'games'})`
    : 'No session running right now.';
  let rankup;
  if (!ranked) rankup = 'Not ranked yet this act.';
  else if (tier >= 24) rankup = `${d.rank.tierName ?? tierName(tier)} · ${Number.isFinite(rr) ? rr : dash} RR (Immortal+ is ranked by RR and leaderboard)`;
  else rankup = Number.isFinite(rr) ? `${Math.max(0, 100 - rr)} RR to ${tierName(tier + 1)}` : `Next rank: ${tierName(tier + 1)}`;

  return {
    riot_id: `${d.account?.name ?? ''}#${d.account?.tag ?? ''}`,
    name: d.account?.name ?? dash,
    rank: d.rank?.tierName ?? (Number.isFinite(tier) ? tierName(tier) : dash),
    rr: Number.isFinite(rr) ? String(rr) : dash,
    last_change: Number.isFinite(d.rank?.lastChange) ? signed(d.rank.lastChange) : dash,
    peak: d.peak?.tierName ?? (d.peak ? tierName(d.peak.tier) : dash),
    peak_season: d.peak?.season ? d.peak.season.toUpperCase() : dash,
    wins: d.season ? String(d.season.wins) : dash,
    losses: d.season ? String(d.season.games - d.season.wins) : dash,
    winrate: d.season?.games ? pct((d.season.wins / d.season.games) * 100) : dash,
    kd: n2(agg.kd.value),
    hs: pct(agg.headshotPct),
    acs: Number.isFinite(agg.acs) ? String(Math.round(agg.acs)) : dash,
    recent_games: String(agg.games),
    last_result: last ? { win: 'Victory', loss: 'Defeat', draw: 'Draw' }[last.result] ?? dash : dash,
    last_score: last ? `${last.roundsWon}–${last.roundsLost}` : dash,
    last_map: last?.map ?? dash,
    last_agent: last?.agent ?? dash,
    last_kda: last ? `${last.kills}/${last.deaths}/${last.assists}` : dash,
    last_rr: Number.isFinite(lastRR) ? signed(lastRR) : dash,
    session_wl: s ? `${s.wins}W ${s.losses}L` : dash,
    session_rr: s && Number.isFinite(s.netRR?.value) ? signed(s.netRR.value) : dash,
    session_kd: s ? n2(s.kd?.value) : dash,
    session_games: s ? String(s.games) : dash,
    session_summary: sessionLine,
    next_rank: ranked && tier < 24 ? tierName(tier + 1) : dash,
    rr_to_next: ranked && tier < 24 && Number.isFinite(rr) ? String(Math.max(0, 100 - rr)) : dash,
    rankup_summary: rankup,
    leaderboard: Number.isFinite(d.rank?.leaderboardRank) ? `#${d.rank.leaderboardRank}` : dash,
  };
}

/**
 * Fill a template. Safe for chat: one line, limited length, and it can never start
 * with "/" or "." (which Twitch treats as chat commands, e.g. "/ban").
 */
export function renderReply(template, values) {
  let out = String(template ?? '').replace(/\{([a-z_]+)\}/g, (m, key) => (key in values ? String(values[key]) : m));
  out = out.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  out = out.replace(/^[/.\\\s]+/, '');
  return out.length > MAX_REPLY ? `${out.slice(0, MAX_REPLY - 1)}…` : out || '—';
}
