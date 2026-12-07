// ─────────────────────────────────────────────────────────────────────────────
// DEMO DATA. A fictional player used for previews until a real account is
// connected. Everything returned here has source: 'demo', and the UI always
// labels it. Never used as a fallback for real statistics.
// ─────────────────────────────────────────────────────────────────────────────

import { tierName } from '../shared/ranks.js';
import { isSessionMatch, summariseSession } from '../shared/session.js';

const MAPS = ['Ascent', 'Bind', 'Haven', 'Lotus', 'Split', 'Sunset', 'Icebox'];
const AGENTS = ['Jett', 'Jett', 'Jett', 'Omen', 'Omen', 'Sova', 'Killjoy'];

// Small deterministic random generator so the demo looks the same every visit.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let simCount = 0;

/**
 * DEMO ONLY: returns a copy of `d` with one extra simulated match on top, so the
 * live-update pipeline (change detection, notifications, animations) can be tested
 * without playing. Never used with real player data.
 */
export function simulateMatch(d, result = Math.random() < 0.55 ? 'win' : 'loss') {
  if (d.source !== 'demo') throw new Error('simulateMatch is for demo data only');
  const win = result === 'win';
  const change = win ? 18 + Math.floor(Math.random() * 9) : -(12 + Math.floor(Math.random() * 9));
  let tier = d.rank.tier;
  let rr = d.rank.rr + change;
  if (rr >= 100 && tier < 27) { tier++; rr -= 100; } else if (rr < 0 && tier > 3) { tier--; rr += 100; }
  rr = Math.max(0, rr);

  const now = Date.now();
  const matchId = `demo-sim-${++simCount}-${now}`;
  const kills = win ? 18 + Math.floor(Math.random() * 8) : 11 + Math.floor(Math.random() * 7);
  const deaths = 12 + Math.floor(Math.random() * 7);
  const match = {
    matchId, startedAt: new Date(now - 35 * 60 * 1000).toISOString(), queue: 'competitive', completed: true,
    map: ['Ascent', 'Bind', 'Lotus', 'Sunset'][simCount % 4], agent: 'Jett', result,
    roundsWon: win ? 13 : 9, roundsLost: win ? 9 : 13, kills, deaths, assists: 4,
    score: 22 * (win ? 255 : 190), headshots: 20, bodyshots: 55, legshots: 5, rrChange: change,
  };
  const next = {
    ...d,
    fetchedAt: new Date(now).toISOString(),
    rank: { ...d.rank, tier, tierName: tierName(tier), rr, lastChange: change },
    history: [...d.history, { matchId, date: new Date(now).toISOString(), tier, tierName: tierName(tier), rr, change }],
    matches: [match, ...d.matches],
  };
  // The simulated match also counts towards the demo session (same rules as real sessions).
  if (d.session) next.session = demoSession(next, d.session.startedAt, d.session.start);
  return next;
}

/** Session summary for the demo player, built exactly like a real one. */
function demoSession(d, startedAt, start) {
  const meta = { id: 'demo-session', started_at: startedAt, ended_at: null, start_tier: start?.tier ?? null, start_rr: start?.rr ?? null };
  const rows = d.matches.filter((m) => isSessionMatch(m, startedAt));
  return summariseSession(meta, rows, { tier: d.rank.tier, rr: d.rank.rr });
}

/** Builds a full DashboardData object for the fictional player. */
export function demoDashboard(now = Date.now()) {
  const r = rng(7331);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const between = (a, b) => a + Math.floor(r() * (b - a + 1));

  const COUNT = 24;
  let tier = 18;
  let rr = 30;
  const history = [];
  const matches = [];

  for (let i = 0; i < COUNT; i++) {
    // Spread matches over ~3 days; the last 5 fall inside today's session.
    const started = now - (COUNT - i) * 42 * 60 * 1000 - (i < COUNT - 5 ? 18 * 3600 * 1000 : 0);
    const win = r() < 0.56;
    const roundsWon = win ? 13 : between(5, 11);
    const roundsLost = win ? between(4, 11) : 13;
    const rounds = roundsWon + roundsLost;
    const kills = between(win ? 15 : 10, win ? 27 : 21);
    const deaths = between(win ? 10 : 14, win ? 17 : 21);
    const headshots = between(14, 30);
    const change = win ? between(17, 26) : -between(12, 21);

    rr += change;
    if (rr >= 100 && tier < 27) { tier++; rr -= 100; }
    else if (rr < 0 && tier > 3) { tier--; rr += 100; }
    rr = Math.max(0, rr);

    const matchId = `demo-${String(i + 1).padStart(4, '0')}`;
    matches.push({
      matchId, startedAt: new Date(started).toISOString(), queue: 'competitive', completed: true,
      map: pick(MAPS), agent: pick(AGENTS), result: win ? 'win' : 'loss',
      roundsWon, roundsLost, kills, deaths, assists: between(2, 11),
      score: Math.round(rounds * between(win ? 210 : 160, win ? 300 : 240)),
      headshots, bodyshots: between(45, 75), legshots: between(3, 10),
      rrChange: change,
    });
    history.push({ matchId, date: new Date(started + 38 * 60 * 1000).toISOString(), tier, tierName: tierName(tier), rr, change });
  }

  const sessionStart = new Date(new Date(matches[COUNT - 5].startedAt).getTime() - 10 * 60 * 1000).toISOString();

  // Rank at the moment the session started = rank after the last match before it.
  const before = history.filter((h) => h.date < sessionStart).at(-1);
  const d = {
    source: 'demo',
    fetchedAt: new Date(now).toISOString(),
    account: { name: 'DemoPlayer', tag: 'OVR', region: 'eu', platform: 'pc', level: 214 },
    rank: { tier, tierName: tierName(tier), rr, lastChange: history.at(-1).change, leaderboardRank: null },
    peak: { tier: 20, tierName: tierName(20), season: 'e9a3' },
    season: { short: 'e10a1', wins: 31, games: 55 },
    history,                       // oldest → newest
    matches: matches.reverse(),    // newest → oldest
  };
  d.session = demoSession(d, sessionStart, before ? { tier: before.tier, rr: before.rr } : null);
  return d;
}
