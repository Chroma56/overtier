// The ONLY place the website talks to the backend. Pages call api.get('/api/...').
// Features: timeouts, identical-request de-duplication, friendly error messages.

const inflight = new Map();

export class ApiError extends Error {
  constructor(code, message, status, retryAfter = null) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter; // seconds, when the server says how long to wait
  }
}

const FRIENDLY = {
  network: 'Could not reach Overtier. Check your internet connection.',
  timeout: 'The server took too long to answer. Please try again.',
  rate_limited: 'Too many requests right now. Overtier will retry automatically.',
  internal: 'Something went wrong on our side. Please try again.',
};

export async function get(path, { timeoutMs = 10000 } = {}) {
  if (inflight.has(path)) return inflight.get(path); // de-duplicate identical calls

  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(path, { headers: { Accept: 'application/json' }, signal: controller.signal, credentials: 'same-origin' });
    } catch (err) {
      const code = err?.name === 'AbortError' ? 'timeout' : 'network';
      throw new ApiError(code, FRIENDLY[code], 0);
    } finally {
      clearTimeout(timer);
    }

    let body = null;
    const isJson = res.headers.get('content-type')?.includes('application/json');
    if (isJson) body = await res.json().catch(() => null);

    if (!res.ok || !isJson) {
      const code = body?.error?.code ?? (res.status === 429 ? 'rate_limited' : !isJson ? 'network' : 'internal');
      const retryAfter = Number(body?.error?.retryAfter) || Number(res.headers.get('Retry-After')) || null;
      throw new ApiError(code, body?.error?.message ?? FRIENDLY[code] ?? FRIENDLY.internal, res.status, retryAfter);
    }
    return body;
  })();

  inflight.set(path, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(path);
  }
}

/** POST / PUT / DELETE with a JSON body. Same error handling as get(). */
export async function send(method, path, body = null, headers = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('network', FRIENDLY.network, 0);
  }
  const data = res.headers.get('content-type')?.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const code = data?.error?.code ?? (res.status === 429 ? 'rate_limited' : 'internal');
    throw new ApiError(code, data?.error?.message ?? FRIENDLY[code] ?? FRIENDLY.internal, res.status);
  }
  return data;
}

export const api = { get, send };
