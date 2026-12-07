// Overtier Cloudflare Worker — entry point.
// Cloudflare serves everything in /public automatically. This code only runs for
// /api/* (our internal API) and /overlay/* (OBS browser sources).

import { json, apiError, withHeaders, cachedJson } from './lib/http.js';
import { handleHealth } from './routes/health.js';
import { handleLookup, handleDashboard } from './routes/player.js';
import { handleMatch } from './routes/match.js';
import { handleActive, handleStart, handleEnd, handleReset, handleHistory, handleDeleteSession } from './routes/sessions.js';
import { handleLogin, handleCallback, handleMe, handleAdopt, handleLogout, handleDeleteAccount } from './routes/auth.js';
import { handleGetLink, handleCreateLink, handleSaveLink, handleRegenerateLink, handleDeleteLink, handleBotCommand } from './routes/commands.js';
import { handleCreate, handleUpdate, handleRegenerate, handleDelete, handleFeed } from './routes/overlays.js';

/** Routes with a value in the path: [method, pattern, handler(request, env, ctx, url, params)] */
const PARAM_ROUTES = [
  ['PUT', /^\/api\/overlays\/([0-9a-f-]{36})$/i, handleUpdate],
  ['DELETE', /^\/api\/overlays\/([0-9a-f-]{36})$/i, handleDelete],
  ['POST', /^\/api\/overlays\/([0-9a-f-]{36})\/regenerate$/i, handleRegenerate],
  ['GET', /^\/api\/overlay-feed\/([A-Za-z0-9_-]{43})$/, handleFeed],
  ['DELETE', /^\/api\/sessions\/([0-9a-f-]{36})$/i, handleDeleteSession],
  ['PUT', /^\/api\/commands\/link\/([0-9a-f-]{36})$/i, handleSaveLink],
  ['DELETE', /^\/api\/commands\/link\/([0-9a-f-]{36})$/i, handleDeleteLink],
  ['POST', /^\/api\/commands\/link\/([0-9a-f-]{36})\/regenerate$/i, handleRegenerateLink],
  ['GET', /^\/api\/cmd\/([A-Za-z0-9_-]{43})\/([A-Za-z]{2,12})$/, handleBotCommand],
];
import { fetchCompetitiveTiers, fetchAgents, fetchMaps } from './providers/game-assets.js';
import { REGIONS, PLATFORMS } from './providers/stats-provider.js';

/** API route table: "METHOD /path" → handler(request, env, ctx, url) */
const API_ROUTES = {
  'GET /api/health': handleHealth,
  'GET /api/player/lookup': handleLookup,
  'GET /api/player/dashboard': handleDashboard,
  'POST /api/overlays': handleCreate,
  'GET /api/match': handleMatch,
  'GET /api/sessions/active': handleActive,
  'GET /api/sessions/history': handleHistory,
  'POST /api/sessions/start': handleStart,
  'POST /api/sessions/end': handleEnd,
  'POST /api/sessions/reset': handleReset,
  'GET /api/auth/twitch/login': handleLogin,
  'GET /api/auth/twitch/callback': handleCallback,
  'GET /api/auth/me': handleMe,
  'POST /api/auth/adopt': handleAdopt,
  'POST /api/auth/logout': handleLogout,
  'POST /api/auth/delete': handleDeleteAccount,
  'GET /api/commands/link': handleGetLink,
  'POST /api/commands/link': handleCreateLink,

  'GET /api/meta': async () =>
    json({ app: 'Overtier', apiVersion: 1, regions: REGIONS, platforms: PLATFORMS }, 200, { cacheSeconds: 3600 }),

  // Rank icons & names, cached at the edge for 12 hours (they only change with game patches).
  'GET /api/assets/tiers': assetRoute('assets:tiers:v1', fetchCompetitiveTiers),
  'GET /api/assets/agents': assetRoute('assets:agents:v1', async () => ({ agents: await fetchAgents() })),
  'GET /api/assets/maps': assetRoute('assets:maps:v1', async () => ({ maps: await fetchMaps() })),
};

/** Game assets change only with patches: cache 12 h at the edge, 1 h in browsers. */
function assetRoute(key, producer) {
  return async (request, env, ctx) => {
    try {
      const { value } = await cachedJson(ctx, key, 43200, producer);
      return json(value, 200, { cacheSeconds: 3600 });
    } catch (err) {
      console.warn(`${key} fetch failed:`, err?.message);
      return apiError('assets_unavailable', 'Game images are temporarily unavailable.', 503);
    }
  };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    try {
      if (url.pathname.startsWith('/api/')) {
        // Only same-origin browser requests are expected; we send no CORS headers,
        // so other websites cannot read our API responses.
        const path = url.pathname.replace(/\/+$/, '');
        const handler = API_ROUTES[`${request.method} ${path}`];
        if (handler) return await handler(request, env, ctx, url);
        for (const [method, pattern, fn] of PARAM_ROUTES) {
          const m = request.method === method && path.match(pattern);
          if (m) return await fn(request, env, ctx, url, m.slice(1));
        }
        return apiError('unknown_route', 'Unknown API route.', 404);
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
