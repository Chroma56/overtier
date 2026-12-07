// ─────────────────────────────────────────────────────────────────────────────
// Overlay data + design config.
// Shared by HUD Studio (editing) and the OBS overlay page (Phase 6), so what you
// design is exactly what appears on stream.
// ─────────────────────────────────────────────────────────────────────────────

import { aggregateMatches, netRR } from '../shared/stats.js';
import { tierName } from '../shared/ranks.js';

/** Every statistic a template can show. */
export const STATS = {
  name: 'Riot ID',
  rank: 'Rank',
  rr: 'RR',
  progress: 'RR progress bar',
  peak: 'Peak rank',
  winrate: 'Win rate (act)',
  record: 'Wins / losses (act)',
  kd: 'K/D (recent)',
  hs: 'Headshot % (recent)',
  acs: 'Average combat score',
  session: 'Session W/L',
  sessionRR: 'Session RR',
  lastGame: 'Last game',
  leaderboard: 'Leaderboard position',
  recent: 'Recent results',
  topAgent: 'Most played agent',
};

/** System fonts only: nothing is downloaded, so overlays load instantly in OBS. */
export const FONTS = {
  sans: { label: 'Sans', css: '"Inter","Segoe UI",system-ui,sans-serif' },
  condensed: { label: 'Condensed', css: '"Bahnschrift","Arial Narrow","Roboto Condensed",sans-serif' },
  display: { label: 'Heavy display', css: '"Segoe UI Black","Arial Black",Impact,sans-serif' },
  mono: { label: 'Monospace', css: '"JetBrains Mono","Cascadia Mono",Consolas,monospace' },
  humanist: { label: 'Humanist', css: '"Trebuchet MS","Segoe UI",sans-serif' },
  serif: { label: 'Serif', css: 'Georgia,"Times New Roman",serif' },
};

/** Allowed ranges for every numeric setting [min, max]. */
export const LIMITS = {
  x: [-400, 1920], y: [-400, 1080], scale: [0.4, 3], width: [160, 1920],
  bgOpacity: [0, 1], fontSize: [10, 40], fontWeight: [300, 900], radius: [0, 60],
  borderWidth: [0, 8], borderOpacity: [0, 1], shadow: [0, 60], glow: [0, 40],
  padding: [0, 48], gap: [0, 40], iconSize: [16, 180], animSpeed: [0, 3],
};

export const BASE_STYLE = {
  bg: '#0b0d12', bgOpacity: 0.86, accent: '#c8f04a', text: '#eceff4',
  font: 'sans', fontSize: 16, fontWeight: 600, radius: 12,
  borderWidth: 1, borderColor: '#ffffff', borderOpacity: 0.1,
  shadow: 24, glow: 0, padding: 14, gap: 12, iconSize: 48, animSpeed: 1,
};

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (v, [lo, hi], fallback) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : fallback);

/**
 * Validate and clean any config (from the editor, a saved preset, or later the database).
 * Unknown keys are dropped; numbers are clamped; colours must be #RRGGBB.
 */
export function sanitizeConfig(raw, templates) {
  const tpl = templates[raw?.template] ? raw.template : Object.keys(templates)[0];
  const def = defaultConfig(tpl, templates);
  const s = { ...def.style, ...(raw?.style ?? {}) };
  const style = {};
  for (const [k, v] of Object.entries(def.style)) {
    if (typeof v === 'string' && v.startsWith('#')) style[k] = HEX.test(s[k]) ? s[k].toLowerCase() : v;
    else if (k === 'font') style[k] = FONTS[s[k]] ? s[k] : v;
    else style[k] = clamp(s[k], LIMITS[k], v);
  }
  const allowed = templates[tpl].stats.map((x) => x.key);
  const seen = new Set();
  const stats = [];
  for (const item of Array.isArray(raw?.stats) ? raw.stats : []) {
    if (allowed.includes(item?.key) && !seen.has(item.key)) { seen.add(item.key); stats.push({ key: item.key, on: Boolean(item.on) }); }
  }
  for (const d of def.stats) if (!seen.has(d.key)) stats.push(d); // newly added stats appear at the end

  return {
    v: 1,
    template: tpl,
    name: typeof raw?.name === 'string' ? raw.name.slice(0, 40) : def.name,
    x: Math.round(clamp(raw?.x, LIMITS.x, def.x)),
    y: Math.round(clamp(raw?.y, LIMITS.y, def.y)),
    scale: Math.round(clamp(raw?.scale, LIMITS.scale, def.scale) * 100) / 100,
    width: Math.round(clamp(raw?.width, LIMITS.width, def.width)),
    style,
    stats,
  };
}

export function defaultConfig(templateId, templates) {
  const t = templates[templateId];
  return {
    v: 1,
    template: templateId,
    name: t.name,
    x: t.position?.x ?? 64,
    y: t.position?.y ?? 64,
    scale: 1,
    width: t.size.w,
    style: { ...BASE_STYLE, ...(t.style ?? {}) },
    stats: t.stats.map((s) => ({ key: s.key, on: s.on !== false })),
  };
}

/**
 * Turn DashboardData into the flat values templates display.
 * Missing data stays null and is shown as "—"; nothing is estimated.
 */
export function buildOverlayData(d, tiers) {
  const agg = aggregateMatches(d.matches);
  const sessionMatches = d.session?.startedAt ? d.matches.filter((m) => m.startedAt >= d.session.startedAt) : null;
  const sess = sessionMatches ? aggregateMatches(sessionMatches) : null;
  const sessRR = sessionMatches ? netRR(sessionMatches.map((m) => m.matchId), d.history) : null;
  const rrById = new Map(d.history.map((h) => [h.matchId, h.change]));
  const t = tiers?.get(d.rank.tier);
  const p = d.peak ? tiers?.get(d.peak.tier) : null;
  const last = d.matches[0];
  const ranked = d.rank.tier >= 3;

  return {
    demo: d.source === 'demo',
    stale: Boolean(d.stale),
    name: d.account.name,
    tag: d.account.tag,
    tier: d.rank.tier,
    tierName: d.rank.tierName ?? tierName(d.rank.tier),
    rr: Number.isFinite(d.rank.rr) ? d.rank.rr : null,
    lastChange: Number.isFinite(d.rank.lastChange) ? d.rank.lastChange : null,
    progress: ranked && d.rank.tier < 24 && Number.isFinite(d.rank.rr) ? Math.min(100, d.rank.rr) / 100 : null,
    nextTierName: ranked && d.rank.tier < 24 ? tierName(d.rank.tier + 1) : null,
    icon: t?.largeIcon ?? null,
    peakTierName: d.peak ? d.peak.tierName ?? tierName(d.peak.tier) : null,
    peakIcon: p?.largeIcon ?? null,
    leaderboardRank: d.rank.leaderboardRank ?? null,
    winRate: d.season?.games ? (d.season.wins / d.season.games) * 100 : null,
    wins: d.season ? d.season.wins : null,
    losses: d.season ? d.season.games - d.season.wins : null,
    kd: agg.kd.value,
    hs: agg.headshotPct,
    acs: agg.acs,
    games: agg.games,
    session: sess ? {
      wins: sess.wins, losses: sess.losses, draws: sess.draws, games: sess.games,
      rr: sessRR.value, rrPartial: !sessRR.complete,
      kd: sess.kd.value, hs: sess.headshotPct, topAgent: sess.topAgents[0]?.agent ?? null,
    } : null,
    lastGame: last ? {
      result: last.result, rr: rrById.get(last.matchId) ?? last.rrChange ?? null,
      agent: last.agent, map: last.map, k: last.kills, d: last.deaths, a: last.assists,
      score: `${last.roundsWon}–${last.roundsLost}`,
    } : null,
    // oldest → newest, up to 10
    recent: d.matches.slice(0, 10).map((m) => ({ result: m.result, rr: rrById.get(m.matchId) ?? m.rrChange ?? null })).reverse(),
  };
}
