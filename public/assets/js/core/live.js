// Live feed: keeps player data fresh without wasting requests.
//
//  • Refreshes every `intervalSec` (default 60 s; the server shares results for 60 s).
//  • Pauses while the tab is hidden; refreshes immediately when you come back if due.
//  • Refreshes immediately when the internet connection returns.
//  • After failures it waits longer each time (exponential backoff, max 10 min),
//    honouring the server's retry-after hint. Recovers automatically.
//  • Stops for problems only the user can fix (wrong Riot ID, no account…).
//  • Change events are computed only between FRESH snapshots (never from stale data).

import { detectChanges } from '../shared/changes.js';

const PERMANENT = new Set(['no_account', 'not_found', 'bad_input', 'invalid_region', 'no_rank', 'no_backend']);
const SLOW = new Set(['invalid_key', 'missing_key']); // admin must fix the key: check every 5 min
const MAX_BACKOFF = 600;

/**
 * @param {object} o
 * @param {() => Promise<object>} o.load              returns DashboardData or throws DataError
 * @param {number} [o.intervalSec]                    0 = manual only (no timer)
 * @param {(data, info) => void} o.onData             info = { events, reason, prev, stale }
 * @param {(err, info) => void} o.onError             info = { lastData, retryInSec, stopped }
 * @param {(status) => void} [o.onStatus]             status = { state, nextAt, failures }
 */
export function createLiveFeed({ load, intervalSec = 60, onData, onError, onStatus = () => {} }) {
  let timer = null;
  let inflight = false;
  let stopped = false;
  let failures = 0;
  let baseline = null;   // last FRESH data (used for change detection)
  let lastData = null;   // last data shown (fresh or stale)
  let nextAt = null;
  let state = 'idle';

  const status = (s) => { state = s; onStatus({ state, nextAt, failures }); };

  function backoffSec(retryAfter) {
    const base = Math.max(intervalSec || 60, 30) * Math.pow(2, Math.max(0, failures - 1));
    const jitter = 0.9 + Math.random() * 0.2; // spread retries so many viewers don't sync up
    return Math.min(MAX_BACKOFF, Math.max(retryAfter || 0, Math.round(base * jitter)));
  }

  function schedule(sec, s) {
    clearTimeout(timer);
    if (stopped || !sec) { nextAt = null; status(s); return; }
    nextAt = Date.now() + sec * 1000;
    if (!document.hidden) timer = setTimeout(() => tick('timer'), sec * 1000);
    status(document.hidden ? 'paused' : s);
  }

  async function tick(reason) {
    if (stopped || inflight) return;
    inflight = true;
    clearTimeout(timer);
    status('loading');
    try {
      const data = await load();
      const fresh = !data.stale;
      const prev = baseline;
      const events = fresh && baseline ? detectChanges(baseline, data) : [];
      if (fresh) { baseline = data; failures = 0; } else failures++;
      lastData = data;
      onData(data, { events, reason, prev, stale: !fresh });
      schedule(fresh ? intervalSec : backoffSec(), fresh ? 'live' : 'retrying');
    } catch (err) {
      const code = err?.code ?? 'unknown';
      // Errors without a code are bugs (not API problems): log the real message for diagnosis.
      if (!err?.code) console.error('[Overtier] Unexpected error while updating:', err);
      if (err?.lastKnown) {
        // Show the last known data (marked stale) but never use it as a baseline.
        failures++;
        lastData = err.lastKnown;
        onData(err.lastKnown, { events: [], reason, prev: baseline, stale: true, error: err });
        schedule(backoffSec(err.retryAfter), 'retrying');
        return;
      }
      if (PERMANENT.has(code)) {
        onError(err, { lastData, retryInSec: null, stopped: true });
        schedule(0, 'stopped');
        return;
      }
      failures++;
      const wait = SLOW.has(code) ? 300 : backoffSec(err?.retryAfter);
      onError(err, { lastData, retryInSec: wait, stopped: false });
      schedule(wait, 'retrying');
    } finally {
      inflight = false;
    }
  }

  function onVisibility() {
    if (stopped) return;
    if (document.hidden) {
      clearTimeout(timer);
      status('paused');
    } else if (nextAt !== null) {
      const remaining = nextAt - Date.now();
      if (remaining <= 0) tick('resume');
      else { timer = setTimeout(() => tick('timer'), remaining); status(failures ? 'retrying' : 'live'); }
    }
  }
  const onOnline = () => { if (!stopped) tick('online'); };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);

  return {
    start() { tick('start'); },
    refresh() { tick('manual'); },
    /** Feed data in directly (used by the demo simulator). Goes through the same change detection. */
    inject(data) {
      const prev = baseline;
      const events = prev && !data.stale ? detectChanges(prev, data) : [];
      if (!data.stale) baseline = data;
      lastData = data;
      onData(data, { events, reason: 'inject', prev, stale: Boolean(data.stale) });
    },
    setInterval(sec) { intervalSec = sec; if (state === 'live') schedule(sec, 'live'); },
    get status() { return { state, nextAt, failures }; },
    stop() {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    },
  };
}
