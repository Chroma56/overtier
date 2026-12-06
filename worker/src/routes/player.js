// Player routes.
//   GET /api/player/lookup?riotId=Name%23TAG
//   GET /api/player/dashboard?puuid=…&region=eu&platform=pc
//
// Caching: dashboard data is shared for 60 s, so many viewers / OBS sources for the
// same player cost one set of upstream requests. A "last known good" copy is kept for
// 7 days and served (marked stale) if HenrikDev is down or rate limiting us.

import { json, apiError, cachedJson, cacheGet, cachePut, tooManyRequests } from '../lib/http.js';
import { createHenrikProvider } from '../providers/henrikdev.js';
import { ProviderError, parseRiotId, REGIONS, PLATFORMS } from '../providers/stats-provider.js';

const DASH_TTL = 60;
const LOOKUP_TTL = 600;
const LAST_GOOD_TTL = 7 * 24 * 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGION_IDS = new Set(REGIONS.map((r) => r.id));
const PLATFORM_IDS = new Set(PLATFORMS.map((p) => p.id));

export async function handleLookup(request, env, ctx, url) {
  if (tooManyRequests(request)) return apiError('rate_limited', 'Too many requests. Please wait a minute.', 429);

  const id = parseRiotId(url.searchParams.get('riotId') ?? '');
  if (!id) return apiError('bad_input', 'Enter your Riot ID as Name#TAG (3–16 character name, 3–5 character tag).', 400);

  try {
    const provider = createHenrikProvider(env.HENRIK_API_KEY);
    const key = `lookup:v1:${id.name.toLowerCase()}#${id.tag.toLowerCase()}`;
    const { value, cached } = await cachedJson(ctx, key, LOOKUP_TTL, () => provider.getAccount(id));
    if (!cached) ctx.waitUntil(recordProvider(true));
    return json({ account: value });
  } catch (err) {
    return providerFailure(err, ctx);
  }
}

export async function handleDashboard(request, env, ctx, url) {
  if (tooManyRequests(request)) return apiError('rate_limited', 'Too many requests. Please wait a minute.', 429);

  const puuid = url.searchParams.get('puuid') ?? '';
  const region = (url.searchParams.get('region') ?? '').toLowerCase();
  const platform = (url.searchParams.get('platform') ?? 'pc').toLowerCase();
  if (!UUID.test(puuid)) return apiError('bad_input', 'Invalid player id. Reconnect your account in Settings.', 400);
  if (!REGION_IDS.has(region)) return apiError('invalid_region', 'Unknown region.', 400);
  if (!PLATFORM_IDS.has(platform)) return apiError('invalid_region', 'Platform must be PC or console.', 400);

  const args = { region, platform, puuid };
  const cacheKey = `dash:v1:${region}:${platform}:${puuid}`;
  const lastGoodKey = `dashlast:v1:${region}:${platform}:${puuid}`;

  try {
    const provider = createHenrikProvider(env.HENRIK_API_KEY);
    const { value, cached } = await cachedJson(ctx, cacheKey, DASH_TTL, () => buildDashboard(provider, args));
    if (!cached) ctx.waitUntil(Promise.all([cachePut(lastGoodKey, value, LAST_GOOD_TTL), recordProvider(true)]));
    return json(value);
  } catch (err) {
    // Temporary problem? Serve the last known data, clearly marked as stale.
    if (err instanceof ProviderError && ['rate_limited', 'upstream_down'].includes(err.code)) {
      const last = await cacheGet(lastGoodKey);
      if (last) {
        ctx.waitUntil(recordProvider(false, err.code));
        return json({ ...last, stale: { since: last.fetchedAt, reason: err.code } });
      }
    }
    return providerFailure(err, ctx);
  }
}

/** Fetch everything the dashboard needs and assemble our DashboardData format. */
async function buildDashboard(provider, args) {
  // Rank first: if the player has no rank data we stop early and save requests.
  const rank = await provider.getRank(args);
  const [history, matches] = await Promise.all([
    provider.getRankHistory(args).catch(softFail),
    provider.getCompetitiveMatches(args).catch(softFail),
  ]);

  // Attach each match's RR change from the RR history (same match id). Never estimated.
  const changeById = new Map((history ?? []).map((h) => [h.matchId, h.change]));
  const joined = (matches ?? []).map((m) => ({ ...m, rrChange: changeById.get(m.matchId) ?? null }));

  return {
    source: 'live',
    fetchedAt: new Date().toISOString(),
    account: { name: rank.account.name, tag: rank.account.tag, region: args.region, platform: args.platform, level: null },
    rank: {
      tier: rank.tier,
      tierName: rank.tierName,
      rr: rank.rr,
      lastChange: rank.lastChange,
      leaderboardRank: rank.leaderboardRank,
      gamesNeededForRating: rank.gamesNeededForRating,
    },
    peak: rank.peak,
    season: rank.season,
    history: history ?? [],
    matches: joined,
    session: null, // Phase 7
    partial: history === null || matches === null ? true : undefined,
  };
}

// History or match list failing shouldn't hide the rank; the UI shows those panels as unavailable.
// Key/limit problems still fail the whole request so the user sees the real cause.
function softFail(err) {
  if (err instanceof ProviderError && ['invalid_key', 'missing_key', 'rate_limited'].includes(err.code)) throw err;
  return null;
}

function providerFailure(err, ctx) {
  if (err instanceof ProviderError) {
    if (['upstream_down', 'rate_limited', 'invalid_key', 'missing_key'].includes(err.code)) ctx.waitUntil(recordProvider(false, err.code));
    const extra = err.retryAfter ? { retryAfter: err.retryAfter } : {};
    return apiError(err.code, err.message, err.status, extra);
  }
  console.error('player route error:', err?.message ?? String(err));
  return apiError('internal', 'Something went wrong on our side.', 500);
}

/** Remember the latest provider result for the Status page (no extra API calls needed). */
export async function recordProvider(ok, code = null) {
  const now = new Date().toISOString();
  const prev = (await cacheGet('provider:henrikdev')) ?? {};
  const next = ok ? { ...prev, lastOk: now, lastCode: null, lastCheck: now } : { ...prev, lastError: now, lastCode: code, lastCheck: now };
  await cachePut('provider:henrikdev', next, 7 * 24 * 3600);
}
