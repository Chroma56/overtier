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
export async function cachedJson(ctx, cacheKey, ttlSeconds, producer) {
  const cache = caches.default;
  const keyRequest = new Request(`https://cache.overtier.internal/${encodeURIComponent(cacheKey)}`);
  const hit = await cache.match(keyRequest);
  if (hit) return { value: await hit.json(), cached: true };

  const value = await producer();
  const stored = new Response(JSON.stringify(value), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttlSeconds}` },
  });
  ctx.waitUntil(cache.put(keyRequest, stored));
  return { value, cached: false };
}
