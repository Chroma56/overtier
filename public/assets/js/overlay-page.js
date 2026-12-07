// OBS browser-source page: /overlay/<secret token>
//
//  • Reads its design + stats from /api/overlay-feed/<token> every 30 s
//    (stats are shared/cached on the server, so many sources cost nothing extra).
//  • Design changes made in HUD Studio appear within ~30 s, no OBS refresh needed.
//  • First load = baseline: refreshing OBS never replays an old match animation.
//  • Network/API trouble: keeps showing the last stats + a small amber "delayed" dot,
//    retries with backoff, and recovers on its own.
//  • Revoked link: the overlay disappears.

import { TEMPLATES } from './overlay/templates.js';
import { createOverlay } from './overlay/renderer.js';
import { buildOverlayData, sanitizeConfig } from './overlay/model.js';
import { loadTiers } from './core/tiers.js';
import { createLiveFeed } from './core/live.js';

const token = decodeURIComponent(location.pathname.split('/')[2] ?? '');
const params = new URLSearchParams(location.search);
if (params.get('bg') === '1') document.body.classList.add('preview-bg');

const stage = document.getElementById('stage');
const fit = () => { stage.style.transform = `scale(${window.innerWidth / 1920})`; };
fit();
window.addEventListener('resize', fit);

const overlay = createOverlay(stage, TEMPLATES);
let configJson = '';
let tiers = null;
let hasData = false;

class FeedError extends Error {
  constructor(code, retryAfter = null) { super(code); this.code = code; this.retryAfter = retryAfter; }
}

async function load() {
  let res;
  try {
    res = await fetch(`/api/overlay-feed/${encodeURIComponent(token)}`, { cache: 'no-store', headers: { Accept: 'application/json' } });
  } catch {
    throw new FeedError('network');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new FeedError(body?.error?.code ?? (res.status === 429 ? 'rate_limited' : 'network'), body?.error?.retryAfter);

  // Apply design changes from HUD Studio (only when something actually changed).
  const nextJson = JSON.stringify(body.config);
  if (nextJson !== configJson) {
    configJson = nextJson;
    overlay.setConfig(sanitizeConfig(body.config, TEMPLATES));
  }
  if (!body.data) throw new FeedError(body.error?.code ?? 'upstream_down', body.error?.retryAfter);
  return body.data;
}

function setStale(on) {
  overlay.element.classList.toggle('ov-stale', on);
}

async function start() {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return; // not a valid link: show nothing
  tiers = await loadTiers();

  const feed = createLiveFeed({
    load,
    intervalSec: 30,
    onData: (data, info) => {
      stage.hidden = false;
      overlay.update(buildOverlayData(data, tiers), info.events);
      hasData = true;
      setStale(Boolean(data.stale));
    },
    onError: (err) => {
      if (err.code === 'overlay_not_found') {
        stage.hidden = true; // revoked or regenerated link: show nothing
        return;
      }
      if (hasData) setStale(true); // keep the last stats on screen
    },
  });
  feed.start();
}

start();
