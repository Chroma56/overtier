// Small helpers shared by every API route.

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/** JSON response with security headers. `cacheSeconds` > 0 allows short shared caching. */
export function json(body, status = 200, { cacheSeconds = 0, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : 'no-store',
      ...SECURITY_HEADERS,
      ...headers,
    },
  });
}

/**
 * Every error the API returns has the same shape, so the website can show a clear message:
 * { error: { code: "machine_readable_code", message: "Human readable text" } }
 */
export function apiError(code, message, status = 400, extra = {}) {
  return json({ error: { code, message, ...extra } }, status);
}

/** Copy a response and add security headers (used for HTML served by the Worker). */
export function withHeaders(response, extra = {}) {
  const res = new Response(response.body, response);
  for (const [k, v] of Object.entries({ ...SECURITY_HEADERS, ...extra })) res.headers.set(k, v);
  return res;
}

/** Read a JSON request body with a size limit. Returns null if missing, too big or invalid. */
export async function readJson(request, maxBytes = 16384) {
  const len = Number(request.headers.get('Content-Length') ?? 0);
  if (len > maxBytes) return null;
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try { return JSON.parse(text); } catch { return null; }
}

/** fetch() with a timeout so a slow upstream API can never hang a request. */
export async function fetchWithTimeout(url, init = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Shared edge cache (Cloudflare Cache API). One upstream request is reused by every
 * visitor and every OBS source in the same data centre until `ttlSeconds` passes.
 * `producer` must return a plain JSON-serialisable value or throw.
 */
const inflight = new Map();

export async function cachedJson(ctx, cacheKey, ttlSeconds, producer) {
  const hit = await cacheGet(cacheKey);
  if (hit !== null) return { value: hit, cached: true };

  // Identical requests arriving at the same time share ONE upstream call.
  if (inflight.has(cacheKey)) return { value: await inflight.get(cacheKey), cached: true };
  const promise = producer();
  inflight.set(cacheKey, promise);
  try {
    const value = await promise;
    ctx.waitUntil(cachePut(cacheKey, value, ttlSeconds));
    return { value, cached: false };
  } finally {
    inflight.delete(cacheKey);
  }
}

const cacheUrl = (key) => new Request(`https://cache.overtier.internal/${encodeURIComponent(key)}`);

/** Read a JSON value from the edge cache, or null. */
export async function cacheGet(key) {
  const hit = await caches.default.match(cacheUrl(key));
  return hit ? hit.json() : null;
}

/** Store a JSON value in the edge cache for ttlSeconds. */
export function cachePut(key, value, ttlSeconds) {
  return caches.default.put(cacheUrl(key), new Response(JSON.stringify(value), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttlSeconds}` },
  }));
}

/**
 * Simple per-visitor limit (per Worker instance): `limit` requests per minute per IP.
 * A first line of defence; stronger, global limits arrive in Phase 10.
 */
const hits = new Map();
export function tooManyRequests(request, limit = 30, bucket = 'default') {
  const ip = `${bucket}:${request.headers.get('CF-Connecting-IP') ?? 'unknown'}`;
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now - entry.start > 60000) {
    hits.set(ip, { start: now, count: 1 });
    if (hits.size > 5000) hits.clear(); // keep memory bounded
    return false;
  }
  entry.count++;
  return entry.count > limit;
}
