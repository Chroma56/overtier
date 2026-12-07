// ─────────────────────────────────────────────────────────────────────────────
// HenrikDev unofficial VALORANT API provider.
// Paths and fields verified against https://api.henrikdev.xyz/openapi.json (v4.6.0)
// on 2026-12-06. Implements the StatsProvider contract in stats-provider.js and
// returns ONLY our own data shapes, so nothing else in the app depends on HenrikDev.
//
// Policy: the API also returns an `elo` value. We deliberately never read it
// (Riot policy forbids MMR/ELO calculators). Only visible rank and RR are used.
// ─────────────────────────────────────────────────────────────────────────────

import { fetchWithTimeout } from '../lib/http.js';
import { ProviderError } from './stats-provider.js';

const BASE = 'https://api.henrikdev.xyz';

// When HenrikDev says we're nearly out of requests, pause upstream calls until the
// window resets (cached / last-known data is served meanwhile). Per Worker instance.
let cooldownUntil = 0;

/** Latest rate-limit info seen, for the status page. */
export const rateInfo = { remaining: null, limit: null, at: null };

export function createHenrikProvider(apiKey) {
  if (!apiKey) throw new ProviderError('missing_key', 'No HenrikDev API key is configured.', { status: 503 });

  async function call(path) {
    if (Date.now() < cooldownUntil) {
      throw new ProviderError('rate_limited', 'Waiting for the API rate limit to reset.', {
        status: 429, retryAfter: Math.ceil((cooldownUntil - Date.now()) / 1000),
      });
    }

    let res;
    try {
      // The key goes in the Authorization header (one of the two methods in the spec).
      // It is never put in a URL, so it can't leak into logs.
      res = await fetchWithTimeout(`${BASE}${path}`, { headers: { Authorization: apiKey, Accept: 'application/json' } }, 9000);
    } catch {
      throw new ProviderError('upstream_down', 'HenrikDev did not respond in time.', { status: 503 });
    }

    trackRateLimit(res);

    let body = null;
    try { body = await res.json(); } catch { /* non-JSON error page */ }

    if (res.ok && body && body.data !== undefined && body.data !== null) return body.data;
    // HenrikDev sometimes answers 200 with no data (e.g. while Riot's API is struggling):
    // treat it as a temporary provider problem so last known stats are shown instead.
    if (res.ok) throw new ProviderError('upstream_down', `HenrikDev returned no data for ${path.split('?')[0].split('/').slice(0, 4).join('/')}.`, { status: 503 });
    throw mapError(res, body);
  }

  return {
    id: 'henrikdev',

    /** Low-level GET returning `data` (used for match details). */
    rawCall: call,

    /** Account by Riot ID → PlayerAccount */
    async getAccount({ name, tag }) {
      return toAccount(await call(`/valorant/v2/account/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`));
    },

    /** Account by PUUID (spec: /valorant/v2/by-puuid/account/{puuid}) → PlayerAccount */
    async getAccountByPuuid({ puuid, force = false }) {
      // force=true bypasses HenrikDev's cache (spec: "Bypass cache and refresh"); used to verify ownership.
      return toAccount(await call(`/valorant/v2/by-puuid/account/${encodeURIComponent(puuid)}${force ? '?force=true' : ''}`));
    },

    /** Current rank, peak and this act's record → RankSnapshot (+ season) */
    async getRank({ region, platform, puuid }) {
      const d = await call(`/valorant/v3/by-puuid/mmr/${region}/${platform}/${encodeURIComponent(puuid)}`);
      const cur = d.current ?? {};
      const seasons = Array.isArray(d.seasonal) ? d.seasonal : [];
      const currentSeasonId = d.latest_update?.season?.id;
      const season = seasons.find((s) => s?.season?.id === currentSeasonId) ?? seasons[seasons.length - 1] ?? null;

      return {
        account: { name: d.account?.name ?? null, tag: d.account?.tag ?? null },
        tier: intOr(cur.tier?.id, 0),
        tierName: cur.tier?.name ?? null,
        rr: intOr(cur.rr, null),
        lastChange: intOr(cur.last_change, null),
        leaderboardRank: intOr(cur.leaderboard_placement?.rank, null),
        gamesNeededForRating: intOr(cur.games_needed_for_rating, null),
        peak: d.peak?.tier ? { tier: intOr(d.peak.tier.id, 0), tierName: d.peak.tier.name ?? null, season: d.peak.season?.short ?? null } : null,
        season: season ? { short: season.season?.short ?? null, wins: intOr(season.wins, 0), games: intOr(season.games, 0) } : null,
      };
    },

    /** Recent ranked RR changes, oldest → newest */
    async getRankHistory({ region, platform, puuid }) {
      const d = await call(`/valorant/v2/by-puuid/mmr-history/${region}/${platform}/${encodeURIComponent(puuid)}`);
      const list = Array.isArray(d.history) ? d.history : [];
      return list
        .filter((h) => h && typeof h.match_id === 'string')
        .map((h) => ({
          matchId: h.match_id,
          date: h.date,
          tier: intOr(h.tier?.id, 0),
          tierName: h.tier?.name ?? null,
          rr: intOr(h.rr, null),
          change: intOr(h.last_change, null),
        }))
        .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    },

    /** Last (up to 10) competitive matches, newest → oldest → MatchSummary[] */
    async getCompetitiveMatches({ region, platform, puuid, size = 10 }) {
      const d = await call(`/valorant/v4/by-puuid/matches/${region}/${platform}/${encodeURIComponent(puuid)}?mode=competitive&size=${Math.min(10, size)}`);
      const list = Array.isArray(d) ? d : [];
      return list
        .map((m) => toMatchSummary(m, puuid))
        .filter(Boolean)
        .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
    },
  };
}

/**
 * Full details of one match (v4 single match, spec path /valorant/v4/match/{affinity}/{match_id}).
 * Trimmed to what the match page needs: player positions and cosmetics are dropped.
 */
export async function getMatchDetail(apiKey, { region, matchId }) {
  const provider = createHenrikProvider(apiKey);
  return toMatchDetail(await provider.rawCall(`/valorant/v4/match/${region}/${encodeURIComponent(matchId)}`));
}

export function toMatchDetail(d) {
  const meta = d?.metadata;
  if (!meta?.match_id) throw new ProviderError('not_found', 'Match not found.', { status: 404 });
  const ref = (p) => p?.puuid ?? null;
  // Show rounds as 1, 2, 3… The API's round ids may start at 0; detect it from the data
  // (kills use the same numbering as rounds).
  const roundsIn = d.rounds ?? [];
  const offset = roundsIn[0]?.id === 0 || (d.kills ?? []).some((k) => k.round === 0) ? 1 : 0;
  return {
    matchId: meta.match_id,
    map: { id: meta.map?.id ?? null, name: meta.map?.name ?? 'Unknown map' },
    startedAt: meta.started_at ?? null,
    lengthMs: intOr(meta.game_length_in_ms, null),
    queue: meta.queue?.id ?? null,
    queueName: meta.queue?.name ?? null,
    season: meta.season?.short ?? null,
    completed: meta.is_completed !== false,
    teams: (d.teams ?? []).map((t) => ({
      id: t.team_id, won: t.won === true, roundsWon: intOr(t.rounds?.won, 0), roundsLost: intOr(t.rounds?.lost, 0),
    })),
    players: (d.players ?? []).map((p) => ({
      puuid: p.puuid, name: p.name, tag: p.tag, team: p.team_id, partyId: p.party_id ?? null,
      agent: { id: p.agent?.id ?? null, name: p.agent?.name ?? 'Unknown' },
      tier: { id: intOr(p.tier?.id, 0), name: p.tier?.name ?? null },
      level: intOr(p.account_level, null),
      stats: {
        score: intOr(p.stats?.score, 0), kills: intOr(p.stats?.kills, 0), deaths: intOr(p.stats?.deaths, 0), assists: intOr(p.stats?.assists, 0),
        headshots: intOr(p.stats?.headshots, 0), bodyshots: intOr(p.stats?.bodyshots, 0), legshots: intOr(p.stats?.legshots, 0),
        damageDealt: intOr(p.stats?.damage?.dealt, 0), damageReceived: intOr(p.stats?.damage?.received, 0),
      },
      economy: { loadoutAvg: numOr(p.economy?.loadout_value?.average, null), spentAvg: numOr(p.economy?.spent?.average, null), spent: intOr(p.economy?.spent?.overall, null) },
      abilities: {
        c: intOr(p.ability_casts?.grenade, null), q: intOr(p.ability_casts?.ability1, null),
        e: intOr(p.ability_casts?.ability2, null), x: intOr(p.ability_casts?.ultimate, null),
      },
    })),
    rounds: roundsIn.map((r, i) => ({
      n: i + 1,
      winner: r.winning_team ?? null,
      winnerRole: r.winning_team_role ?? null,
      result: r.result ?? null,
      plant: r.plant ? { site: r.plant.site ?? null, by: ref(r.plant.player), timeMs: intOr(r.plant.round_time_in_ms, null) } : null,
      defuse: r.defuse ? { by: ref(r.defuse.player), timeMs: intOr(r.defuse.round_time_in_ms, null) } : null,
      players: (r.stats ?? []).map((s) => ({
        puuid: ref(s.player),
        kills: intOr(s.stats?.kills, 0), score: intOr(s.stats?.score, 0),
        headshots: intOr(s.stats?.headshots, 0), bodyshots: intOr(s.stats?.bodyshots, 0), legshots: intOr(s.stats?.legshots, 0),
        damage: (s.damage_events ?? []).reduce((sum, e) => sum + intOr(e.damage, 0), 0),
        loadout: intOr(s.economy?.loadout_value, null), remaining: intOr(s.economy?.remaining, null),
        weapon: s.economy?.weapon?.name ?? null, armor: s.economy?.armor?.name ?? null,
        afk: s.was_afk === true,
      })),
    })),
    kills: (d.kills ?? []).map((k) => ({
      round: intOr(k.round, 0) + offset,
      timeMs: intOr(k.time_in_round_in_ms, 0),
      killer: ref(k.killer), victim: ref(k.victim),
      assistants: (k.assistants ?? []).map(ref).filter(Boolean),
      weapon: k.weapon?.name ?? null,
    })),
  };
}

/** Convert one v4 match into our MatchSummary for the given player. Returns null if unusable. */
export function toMatchSummary(m, puuid) {
  const meta = m?.metadata;
  if (!meta?.match_id) return null;
  if (meta.queue?.id && meta.queue.id !== 'competitive') return null;

  const players = Array.isArray(m.players) ? m.players : [];
  const p = players.find((x) => x?.puuid === puuid);
  if (!p) return null;

  const teams = Array.isArray(m.teams) ? m.teams : [];
  const team = teams.find((t) => t?.team_id === p.team_id);
  const anyoneWon = teams.some((t) => t?.won === true);
  const result = team?.won ? 'win' : anyoneWon ? 'loss' : 'draw';
  const s = p.stats ?? {};

  return {
    matchId: meta.match_id,
    startedAt: meta.started_at,
    queue: 'competitive',
    completed: meta.is_completed !== false,
    map: meta.map?.name ?? 'Unknown map',
    mapId: meta.map?.id ?? null,
    agent: p.agent?.name ?? 'Unknown agent',
    agentId: p.agent?.id ?? null,
    result,
    roundsWon: intOr(team?.rounds?.won, 0),
    roundsLost: intOr(team?.rounds?.lost, 0),
    kills: intOr(s.kills, 0),
    deaths: intOr(s.deaths, 0),
    assists: intOr(s.assists, 0),
    score: intOr(s.score, 0),
    headshots: intOr(s.headshots, 0),
    bodyshots: intOr(s.bodyshots, 0),
    legshots: intOr(s.legshots, 0),
    rrChange: null, // filled from RR history (joined by matchId)
  };
}

/** Turn a HenrikDev error response into a ProviderError with one of our codes. */
export function mapError(res, body) {
  const first = Array.isArray(body?.errors) ? body.errors[0] : null;
  const code = Number(first?.code);
  const status = res.status;
  const retryAfter = Number(res.headers.get('Retry-After') ?? res.headers.get('X-RateLimit-Reset')) || null;

  if (status === 401) return new ProviderError('missing_key', 'The API key was not accepted (missing).', { status: 503 });
  if (status === 403) return new ProviderError('invalid_key', 'The API key is invalid or revoked.', { status: 503 });
  if (status === 429) {
    if (retryAfter) cooldownUntil = Math.max(cooldownUntil, Date.now() + retryAfter * 1000);
    return new ProviderError('rate_limited', 'Rate limited by HenrikDev.', { status: 429, retryAfter });
  }
  if (code === 22 || code === 24 || code === 26 || code === 36) return new ProviderError('not_found', 'Player or match not found.', { status: 404 });
  if (code === 23) return new ProviderError('invalid_region', 'No data for this player in that region.', { status: 404 });
  if (code === 25) return new ProviderError('no_rank', 'No competitive rank data.', { status: 404 });
  if (code === 6 || code === 42) return new ProviderError('invalid_region', 'Invalid region or platform.', { status: 400 });
  if (code === 43 || code === 34 || code === 35 || status === 400) return new ProviderError('bad_input', 'Invalid player details.', { status: 400 });
  if (status === 404) return new ProviderError('not_found', 'Not found.', { status: 404 });
  return new ProviderError('upstream_down', `HenrikDev error (HTTP ${status}).`, { status: 503 });
}

function trackRateLimit(res) {
  const remaining = Number(res.headers.get('X-RateLimit-Remaining'));
  const limit = Number(res.headers.get('X-RateLimit-Limit'));
  const reset = Number(res.headers.get('X-RateLimit-Reset'));
  if (Number.isFinite(remaining)) {
    rateInfo.remaining = remaining;
    rateInfo.limit = Number.isFinite(limit) ? limit : rateInfo.limit;
    rateInfo.at = new Date().toISOString();
    // Keep a small safety margin so we never actually hit the limit.
    if (remaining <= 2 && Number.isFinite(reset) && reset > 0) cooldownUntil = Date.now() + reset * 1000;
  }
}

/** v2 account (by name or by PUUID) → PlayerAccount */
function toAccount(d) {
  return {
    puuid: d.puuid,
    name: d.name,
    tag: d.tag,
    region: typeof d.region === 'string' ? d.region.toLowerCase() : null,
    platforms: Array.isArray(d.platforms) ? d.platforms.map((p) => String(p).toLowerCase()) : [],
    accountLevel: Number.isFinite(d.account_level) ? d.account_level : null,
    cardId: typeof d.card === 'string' && d.card ? d.card : null,
  };
}

function intOr(v, fallback) {
  return Number.isFinite(v) ? Math.trunc(v) : fallback;
}

function numOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}
