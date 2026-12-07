// GET /api/match?region=eu&id=<match uuid>
// Full details of one match for the match page. Finished matches never change, so they
// are cached at the edge for 7 days: opening a match again costs no API requests.

import { json, apiError, cachedJson, tooManyRequests } from '../lib/http.js';
import { getMatchDetail } from '../providers/henrikdev.js';
import { providerFailure, UUID, REGION_IDS } from './player.js';

const FINISHED_TTL = 7 * 24 * 3600;

export async function handleMatch(request, env, ctx, url) {
  if (tooManyRequests(request, 30, 'match')) return apiError('rate_limited', 'Too many requests. Please wait a minute.', 429);
  const id = url.searchParams.get('id') ?? '';
  const region = (url.searchParams.get('region') ?? '').toLowerCase();
  if (!UUID.test(id)) return apiError('bad_input', 'Invalid match id.', 400);
  if (!REGION_IDS.has(region)) return apiError('invalid_region', 'Unknown region.', 400);

  try {
    const { value } = await cachedJson(ctx, `match:v1:${region}:${id}`, FINISHED_TTL, () => getMatchDetail(env.HENRIK_API_KEY, { region, matchId: id }));
    return json(value, 200, { cacheSeconds: value.completed ? 3600 : 0 });
  } catch (err) {
    return providerFailure(err, ctx);
  }
}
