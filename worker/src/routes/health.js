// GET /api/health — operational status of each part of the service.
// The result is cached for 30 s so the status page can't flood upstream APIs.

import { json, cachedJson, cacheGet } from '../lib/http.js';
import { pingGameAssets } from '../providers/game-assets.js';

export async function handleHealth(request, env, ctx) {
  const { value, cached } = await cachedJson(ctx, 'health:v1', 30, () => runChecks(env));
  return json({ ...value, cached }, 200);
}

async function runChecks(env) {
  const checkedAt = new Date().toISOString();

  const [assets, database, stats] = await Promise.all([
    timed(() => pingGameAssets()),
    env.DB ? timed(() => env.DB.prepare('SELECT 1 AS ok').first()) : null,
    cacheGet('provider:henrikdev').catch(() => null),
  ]);

  const services = [
    { id: 'backend', name: 'Backend API', state: 'operational', detail: 'Responding normally.' },
    statsService(env, stats),
    {
      id: 'assets',
      name: 'Game assets API',
      state: assets.ok ? 'operational' : 'outage',
      detail: assets.ok
        ? `valorant-api.com responding (game version ${assets.value?.version ?? 'unknown'}).`
        : 'valorant-api.com is not responding. Cached rank icons are still used.',
      latencyMs: assets.ms,
    },
    {
      id: 'database',
      name: 'Database',
      state: database === null ? 'not_configured' : database.ok ? 'operational' : 'outage',
      detail: database === null ? 'Database is connected in a later phase.' : database.ok ? 'D1 responding.' : 'D1 query failed.',
      latencyMs: database?.ms,
    },
    env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET
      ? { id: 'auth', name: 'Authentication (Twitch)', state: 'operational', detail: 'Sign in with Twitch is configured.' }
      : { id: 'auth', name: 'Authentication (Twitch)', state: 'not_configured', detail: 'Add the Twitch Client ID and Secret in Cloudflare (setup guide, Step 6).' },
    {
      id: 'overlay',
      name: 'Overlay service',
      state: database === null ? 'not_configured' : database.ok ? 'operational' : 'outage',
      detail: database === null ? 'Needs the database (setup guide, Step 5).' : database.ok ? 'OBS overlay links are being served.' : 'Overlay links are unavailable while the database is down.',
    },
  ];

  const order = { outage: 3, degraded: 2, unknown: 1, not_configured: 0, operational: 0 };
  const worst = services.reduce((w, s) => Math.max(w, order[s.state] ?? 0), 0);
  const overall = worst >= 3 ? 'outage' : worst === 2 ? 'degraded' : 'operational';

  return { overall, checkedAt, services, incidents: [] };
}

// The stats provider is judged from real requests (recorded by routes/player.js),
// so the status page never spends any of the HenrikDev rate limit.
function statsService(env, s) {
  const base = { id: 'stats', name: 'Player statistics API (HenrikDev)' };
  if (!env.HENRIK_API_KEY) return { ...base, state: 'not_configured', detail: 'No HenrikDev API key set. See Help → Get a HenrikDev API key.' };
  if (!s?.lastCheck) return { ...base, state: 'unknown', detail: 'Key configured. No player data requested yet.' };

  const failedLast = s.lastError && (!s.lastOk || s.lastError > s.lastOk);
  if (!failedLast) return { ...base, state: 'operational', detail: `Last successful request ${ago(s.lastOk)}.`, lastOk: s.lastOk };

  const reason = {
    rate_limited: ['degraded', 'Rate limited. Serving cached stats until the limit resets.'],
    upstream_down: ['outage', 'HenrikDev is not responding. Serving last known stats.'],
    invalid_key: ['outage', 'The API key was rejected. It must be replaced.'],
    missing_key: ['outage', 'The API key was not accepted.'],
  }[s.lastCode] ?? ['degraded', 'The last request failed.'];
  return { ...base, state: reason[0], detail: `${reason[1]}${s.lastOk ? ` Last success ${ago(s.lastOk)}.` : ''}`, lastOk: s.lastOk ?? null };
}

function ago(iso) {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

async function timed(fn) {
  const start = Date.now();
  try {
    const value = await fn();
    return { ok: true, value, ms: Date.now() - start };
  } catch (err) {
    console.warn('health check failed:', err?.message ?? String(err));
    return { ok: false, ms: Date.now() - start };
  }
}
