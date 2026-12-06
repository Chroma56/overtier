// Overtier Cloudflare Worker — entry point.
// Cloudflare serves everything in /public automatically. This code only runs for
// /api/* (our internal API) and /overlay/* (OBS browser sources).

import { json, apiError, withHeaders, cachedJson } from './lib/http.js';
import { handleHealth } from './routes/health.js';
import { handleLookup, handleDashboard } from './routes/player.js';
import { fetchCompetitiveTiers } from './providers/game-assets.js';
import { REGIONS, PLATFORMS } from './providers/stats-provider.js';

/** API route table: "METHOD /path" → handler(request, env, ctx, url) */
const API_ROUTES = {
  'GET /api/health': handleHealth,
  'GET /api/player/lookup': handleLookup,
  'GET /api/player/dashboard': handleDashboard,

  'GET /api/meta': async () =>
    json({ app: 'Overtier', apiVersion: 1, regions: REGIONS, platforms: PLATFORMS }, 200, { cacheSeconds: 3600 }),

  // Rank icons & names, cached at the edge for 12 hours (they only change with game patches).
  'GET /api/assets/tiers': async (request, env, ctx) => {
    try {
      const { value } = await cachedJson(ctx, 'assets:tiers:v1', 43200, fetchCompetitiveTiers);
      return json(value, 200, { cacheSeconds: 3600 });
    } catch (err) {
      console.warn('tiers fetch failed:', err?.message);
      return apiError('assets_unavailable', 'Rank icons are temporarily unavailable.', 503);
    }
  },
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    try {
      if (url.pathname.startsWith('/api/')) {
        // Only same-origin browser requests are expected; we send no CORS headers,
        // so other websites cannot read our API responses.
        const handler = API_ROUTES[`${request.method} ${url.pathname.replace(/\/+$/, '')}`];
        if (!handler) return apiError('not_found', 'Unknown API route.', 404);
        return await handler(request, env, ctx, url);
      }

      if (url.pathname.startsWith('/overlay/')) {
        // Every overlay link shows the same lightweight page; the page reads its id from the URL.
        const page = await env.ASSETS.fetch(new Request(new URL('/overlay/', url), request));
        return withHeaders(page, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      // Never log request bodies, headers or keys — only the message.
      console.error('Unhandled error:', err?.message ?? String(err));
      return apiError('internal', 'Something went wrong on our side. Please try again.', 500);
    }
  },
};
