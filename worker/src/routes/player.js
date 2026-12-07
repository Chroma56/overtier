// Player routes.
//   GET /api/player/lookup?riotId=Name%23TAG
//   GET /api/player/dashboard?puuid=…&region=eu&platform=pc
//
// Caching: dashboard data is shared for 60 s, so many viewers / OBS sources for the
// same player cost one set of upstream requests. A "last known good" copy is kept for
// 7 days and served (marked stale) if HenrikDev is down or rate limiting us.

import { json, apiError, cachedJson, cacheGet, cachePut, tooManyRequests } from '../lib/http.js';
import { createHenrikProvider } from '../providers/henrikdev.js';
import { fetchPlayerCard } from '../providers/game-assets.js';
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

  try {
    return json(await getDashboardData(env, ctx, { region, platform, puuid }));
  } catch (err) {
    return providerFailure(err, ctx);
  }
}

/**
 * The single way to get a player's DashboardData (used by the dashboard AND OBS overlays).
 * Shared 60 s cache; on temporary provider trouble returns the last known copy marked stale.
 * Throws ProviderError otherwise.
 */
export async function getDashboardData(env, ctx, args) {
  const { region, platform, puuid } = args;
  const cacheKey = `dash:v1:${region}:${platform}:${puuid}`;
  const lastGoodKey = `dashlast:v1:${region}:${platform}:${puuid}`;
  try {
    const provider = createHenrikProvider(env.HENRIK_API_KEY);
    const { value, cached } = await cachedJson(ctx, cacheKey, DASH_TTL, () => buildDashboard(provider, args, ctx));
    if (!cached) ctx.waitUntil(Promise.all([cachePut(lastGoodKey, value, LAST_GOOD_TTL), recordProvider(true)]));
    return value;
  } catch (caught) {
    // Unexpected data from the provider (a bug or an odd response) must not break the page:
    // log it in full for diagnosis, then handle it like a temporary outage (last known stats).
    let err = caught;
    if (!(err instanceof ProviderError)) {
      console.error('Dashboard build failed:', err?.step ?? 'unknown step', err?.stack ?? String(err));
      err = new ProviderError('upstream_down', `Unexpected stats data (${err?.step ?? 'unknown'} step).`, { status: 503 });
      err.step = caught?.step ?? null;
    }
    if (err instanceof ProviderError && ['rate_limited', 'upstream_down'].includes(err.code)) {
      const last = await cacheGet(lastGoodKey);
      if (last) {
        ctx.waitUntil(recordProvider(false, err.code));
        return { ...last, stale: { since: last.fetchedAt, reason: err.code } };
      }
    }
    throw err;
  }
}

export { providerFailure, UUID, REGION_IDS, PLATFORM_IDS };

/** Fetch everything the dashboard needs and assemble our DashboardData format. */
async function buildDashboard(provider, args, ctx) {
  // Rank first: if the player has no rank data we stop early and save requests.
  const rank = await step('rank', () => provider.getRank(args));
  const [history, matches, profile] = await Promise.all([
    step('history', () => provider.getRankHistory(args)).catch(softFail),
    step('matches', () => provider.getCompetitiveMatches(args)).catch(softFail),
    loadProfile(provider, args.puuid, ctx), // player card + level; cached for an hour
  ]);

  // Attach each match's RR change from the RR history (same match id). Never estimated.
  const changeById = new Map((history ?? []).map((h) => [h.matchId, h.change]));
  const joined = (matches ?? []).map((m) => ({ ...m, rrChange: changeById.get(m.matchId) ?? null }));

  return {
    source: 'live',
    fetchedAt: new Date().toISOString(),
    account: {
      name: rank.account.name ?? profile?.name ?? 'Unknown',
      tag: rank.account.tag ?? profile?.tag ?? '',
      region: args.region,
      platform: args.platform,
      level: profile?.level ?? null,
      card: profile?.card ?? null, // { small, wide } image URLs of the in-game player card
    },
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

/**
 * Player card art + account level. Cached for 1 hour (cards rarely change), so this
 * costs at most one extra HenrikDev request per player per hour. Never fails the page.
 */
async function loadProfile(provider, puuid, ctx) {
  try {
    const { value } = await cachedJson(ctx, `profile:v1:${puuid}`, 3600, async () => {
      const acct = await provider.getAccountByPuuid({ puuid });
      const card = acct.cardId ? await fetchPlayerCard(acct.cardId).catch(() => null) : null;
      return { name: acct.name, tag: acct.tag, level: acct.accountLevel, card };
    });
    return value;
  } catch (err) {
    if (err instanceof ProviderError && ['invalid_key', 'missing_key'].includes(err.code)) throw err;
    return null;
  }
}

/** Run one step and tag unexpected errors with its name (for the logs). */
async function step(name, fn) {
  try {
    return await fn();
  } catch (err) {
    if (!(err instanceof ProviderError) && err && typeof err === 'object') {
      console.error(`Stats step "${name}" failed:`, err.stack ?? String(err));
      err.step = name;
    }
    throw err;
  }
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
    const extra = { ...(err.retryAfter ? { retryAfter: err.retryAfter } : {}), ...(err.step ? { step: err.step } : {}) };
    return apiError(err.code, err.message, err.status, extra);
  }
  console.error('player route error:', err?.stack ?? String(err));
  return apiError('internal', 'Something went wrong on our side.', 500);
}

/** Remember the latest provider result for the Status page (no extra API calls needed). */
export async function recordProvider(ok, code = null) {
  const now = new Date().toISOString();
  const prev = (await cacheGet('provider:henrikdev')) ?? {};
  const next = ok ? { ...prev, lastOk: now, lastCode: null, lastCheck: now } : { ...prev, lastError: now, lastCode: code, lastCheck: now };
  await cachePut('provider:henrikdev', next, 7 * 24 * 3600);
}
