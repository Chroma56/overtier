// GET /api/health — operational status of each part of the service.
// The result is cached for 30 s so the status page can't flood upstream APIs.

import { json, cachedJson } from '../lib/http.js';
import { pingGameAssets } from '../providers/game-assets.js';

export async function handleHealth(request, env, ctx) {
  const { value, cached } = await cachedJson(ctx, 'health:v1', 30, () => runChecks(env));
  return json({ ...value, cached }, 200);
}

async function runChecks(env) {
  const checkedAt = new Date().toISOString();

  const [assets, database] = await Promise.all([
    timed(() => pingGameAssets()),
    env.DB ? timed(() => env.DB.prepare('SELECT 1 AS ok').first()) : null,
  ]);

  const services = [
    { id: 'backend', name: 'Backend API', state: 'operational', detail: 'Responding normally.' },
    {
      id: 'stats',
      name: 'Player statistics API',
      state: env.HENRIK_API_KEY ? 'unknown' : 'not_configured',
      detail: env.HENRIK_API_KEY
        ? 'Live checks arrive in Phase 3.'
        : 'No HenrikDev API key set yet. Added in Phase 3.',
    },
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
    { id: 'auth', name: 'Authentication', state: 'not_configured', detail: 'Twitch sign-in arrives in Phase 8.' },
    { id: 'overlay', name: 'Overlay service', state: 'not_configured', detail: 'Browser-source overlays arrive in Phase 6.' },
  ];

  const order = { outage: 3, degraded: 2, unknown: 1, not_configured: 0, operational: 0 };
  const worst = services.reduce((w, s) => Math.max(w, order[s.state] ?? 0), 0);
  const overall = worst >= 3 ? 'outage' : worst === 2 ? 'degraded' : 'operational';

  return { overall, checkedAt, services, incidents: [] };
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
