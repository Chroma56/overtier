// ─────────────────────────────────────────────────────────────────────────────
// Overlay renderer: draws one HUD template from (config, data) and animates
// changes. Used by HUD Studio's preview and by the OBS overlay page (Phase 6).
//
//  • Re-draws only when the output actually changes → no flicker in OBS.
//  • RR numbers count, bars/rings glide to their new value.
//  • play(events) shows banners + effects one after another (queued).
//  • Speed comes from the design ("Animation speed"; 0 = off).
// ─────────────────────────────────────────────────────────────────────────────

import { FONTS } from './model.js';
import { signed } from '../shared/stats.js';

export function createOverlay(host, templates) {
  const root = document.createElement('div');
  root.className = 'ov-root';
  const inner = document.createElement('div');
  inner.className = 'ov-inner';
  const banner = document.createElement('div');
  banner.className = 'ov-banner';
  banner.setAttribute('aria-hidden', 'true');
  inner.append(banner);
  const content = document.createElement('div');
  inner.prepend(content);
  root.append(inner);
  host.append(root);

  let cfg = null;
  let data = null;
  let lastHtml = '';
  const queue = [];
  let playing = false;
  const timers = new Set();

  const speed = () => cfg?.style.animSpeed ?? 1;
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  function applyStyle() {
    const s = cfg.style;
    const t = templates[cfg.template];
    const r = root.style;
    r.setProperty('--ov-bg', rgba(s.bg, s.bgOpacity));
    r.setProperty('--ov-text', s.text);
    r.setProperty('--ov-muted', rgba(s.text, 0.62));
    r.setProperty('--ov-accent', s.accent);
    r.setProperty('--ov-accent-soft', rgba(s.accent, 0.16));
    r.setProperty('--ov-accent-glow', s.glow > 0 ? rgba(s.accent, 0.45) : 'transparent');
    r.setProperty('--ov-accent-glow-strong', rgba(s.accent, 0.6));
    r.setProperty('--ov-accent-ink', inkFor(s.accent));
    r.setProperty('--ov-bc', rgba(s.borderColor, s.borderOpacity));
    r.setProperty('--ov-bw', `${s.borderWidth}px`);
    r.setProperty('--ov-radius', `${s.radius}px`);
    r.setProperty('--ov-font', FONTS[s.font]?.css ?? FONTS.sans.css);
    r.setProperty('--ov-fs', `${s.fontSize}px`);
    r.setProperty('--ov-fw', String(s.fontWeight));
    r.setProperty('--ov-shadow', `${s.shadow}px`);
    r.setProperty('--ov-glow', `${s.glow}px`);
    r.setProperty('--ov-pad', `${s.padding}px`);
    r.setProperty('--ov-gap', `${s.gap}px`);
    r.setProperty('--ov-icon', `${s.iconSize}px`);
    r.setProperty('--ov-speed', String(Math.max(0.1, s.animSpeed)));
    root.classList.toggle('ov-noanim', s.animSpeed === 0);
    root.dataset.template = cfg.template;
    r.left = `${cfg.x}px`;
    r.top = `${cfg.y}px`;
    r.transform = `scale(${cfg.scale})`;
    r.width = t.resizable ? `${cfg.width}px` : `${t.size.w}px`;
  }

  function draw() {
    const out = templates[cfg.template].render(data, cfg).value;
    if (out !== lastHtml) {
      content.innerHTML = out;
      lastHtml = out;
    }
  }

  /** Smoothly move numbers/bars from the old data to the new. */
  function animateValues(prev, next) {
    if (speed() === 0) return;
    const dur = 900 / speed();
    const rrFrom = prev.tier === next.tier ? prev.rr : next.tier > prev.tier ? 0 : 100;
    if (Number.isFinite(rrFrom) && Number.isFinite(next.rr) && rrFrom !== next.rr) {
      content.querySelectorAll('[data-ov-rr]').forEach((el) => tween(el, rrFrom, next.rr, dur));
    }
    const pFrom = prev.tier === next.tier ? prev.progress : next.tier > prev.tier ? 0 : 1;
    if (Number.isFinite(pFrom) && Number.isFinite(next.progress) && pFrom !== next.progress) {
      content.querySelectorAll('[data-ov-bar]').forEach((el) => glide(el, 'transform', `scaleX(${pFrom})`, `scaleX(${next.progress})`));
      content.querySelectorAll('[data-ov-ring]').forEach((el) => glide(el, 'strokeDashoffset', String(100 - pFrom * 100), String(100 - next.progress * 100)));
    }
  }

  function playNext() {
    const ev = queue.shift();
    if (!ev) { playing = false; return; }
    playing = true;
    const { text, cls, fx } = eventLook(ev);
    banner.textContent = text;
    banner.className = `ov-banner ${cls}`;
    void banner.offsetWidth; // restart animation
    banner.classList.add('is-shown');
    root.classList.remove(...FX_CLASSES);
    void root.offsetWidth;
    if (fx) root.classList.add(fx);
    const showMs = speed() === 0 ? 2500 : (600 / speed()) * 4.5;
    later(() => {
      banner.classList.remove('is-shown');
      root.classList.remove(...FX_CLASSES);
      later(playNext, 150);
    }, showMs);
  }

  return {
    element: root,
    setConfig(next) {
      cfg = next;
      applyStyle();
      if (data) draw();
    },
    /** New data. `events` (from detectChanges) are played as banners/effects. */
    update(next, events = []) {
      const prev = data;
      data = next;
      if (!cfg) return;
      draw();
      if (prev) animateValues(prev, next);
      if (events.length) this.play(events);
    },
    play(events) {
      queue.push(...events.slice(0, 4));
      if (queue.length > 6) queue.splice(0, queue.length - 6);
      if (!playing) playNext();
    },
    clearEvents() {
      queue.length = 0;
      timers.forEach(clearTimeout);
      timers.clear();
      playing = false;
      banner.classList.remove('is-shown');
      root.classList.remove(...FX_CLASSES);
    },
    destroy() {
      this.clearEvents();
      root.remove();
    },
  };
}

const FX_CLASSES = ['ov-fx-win', 'ov-fx-loss', 'ov-fx-promo', 'ov-fx-demo', 'ov-fx-up', 'ov-fx-down', 'ov-fx-session', 'ov-fx-lb'];

/** Banner text + effect class for each event type. */
function eventLook(e) {
  const rr = Number.isFinite(e.rrChange) ? ` ${signed(e.rrChange)}` : '';
  switch (e.type) {
    case 'match':
      if (e.result === 'win') return { text: `Victory${rr}`, cls: 'is-win', fx: 'ov-fx-win' };
      if (e.result === 'loss') return { text: `Defeat${rr}`, cls: 'is-loss', fx: 'ov-fx-loss' };
      if (e.result === 'draw') return { text: `Draw${rr}`, cls: '', fx: 'ov-fx-session' };
      return { text: `Match finished${rr}`, cls: '', fx: rr.includes('+') ? 'ov-fx-up' : 'ov-fx-down' };
    case 'promotion': return { text: `Rank up · ${e.toName}`, cls: '', fx: 'ov-fx-promo' };
    case 'placed': return { text: `Ranked · ${e.toName}`, cls: '', fx: 'ov-fx-promo' };
    case 'demotion': return { text: `Rank down · ${e.toName}`, cls: 'is-demo', fx: 'ov-fx-demo' };
    case 'rr': return { text: `${signed(e.delta)} RR`, cls: e.delta < 0 ? 'is-loss' : 'is-win', fx: e.delta < 0 ? 'ov-fx-down' : 'ov-fx-up' };
    case 'leaderboard': return { text: `Leaderboard #${e.to} ${e.to < e.from ? '▲' : '▼'}`, cls: '', fx: 'ov-fx-lb' };
    case 'session': return { text: 'Session updated', cls: '', fx: 'ov-fx-session' };
    default: return { text: 'Update', cls: '', fx: null };
  }
}

function tween(el, from, to, dur) {
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    el.textContent = String(Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3))));
    if (t < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function glide(el, prop, from, to) {
  el.style[prop] = from;
  requestAnimationFrame(() => requestAnimationFrame(() => { el.style[prop] = to; }));
}

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function inkFor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? '#0b0d12' : '#ffffff';
}
