// ─────────────────────────────────────────────────────────────────────────────
// The ten original Overtier HUD templates.
// Each template: id, name, blurb, size (natural width), resizable, default stats
// (order + on/off), style overrides, and render(data, config) → safe HTML.
// All text goes through html`` so player names can never inject code.
// ─────────────────────────────────────────────────────────────────────────────

import { html } from '../core/dom.js';
import { signed } from '../shared/stats.js';

// ── value formatting ───────────────────────────────────────────────────────
const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '—');
const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '—');
const RES = { win: 'W', loss: 'L', draw: 'D' };

const SHORT = {
  name: 'Player', rank: 'Rank', rr: 'RR', progress: 'Next', peak: 'Peak', winrate: 'Win %', record: 'Act W/L',
  kd: 'K/D', hs: 'HS%', acs: 'ACS', session: 'Session', sessionRR: 'Session RR', lastGame: 'Last', leaderboard: 'Leaderboard',
  recent: 'Recent', topAgent: 'Agent',
};

function value(key, o) {
  switch (key) {
    case 'name': return `${o.name}#${o.tag}`;
    case 'rank': return o.tierName;
    case 'rr': return html`<span data-ov-rr>${o.rr ?? '—'}</span>`;
    case 'progress': return o.nextTierName && o.rr !== null ? `${100 - o.rr} to ${o.nextTierName}` : '—';
    case 'peak': return o.peakTierName ?? '—';
    case 'winrate': return pct(o.winRate);
    case 'record': return o.wins === null ? '—' : `${o.wins}W ${o.losses}L`;
    case 'kd': return n2(o.kd);
    case 'hs': return pct(o.hs);
    case 'acs': return Number.isFinite(o.acs) ? Math.round(o.acs) : '—';
    case 'session': return o.session ? `${o.session.wins}W ${o.session.losses}L` : '—';
    case 'sessionRR': return o.session && Number.isFinite(o.session.rr) ? signed(o.session.rr) : '—';
    case 'lastGame': return o.lastGame ? `${RES[o.lastGame.result] ?? '?'} ${Number.isFinite(o.lastGame.rr) ? signed(o.lastGame.rr) : ''}`.trim() : '—';
    case 'leaderboard': return o.leaderboardRank ? `#${o.leaderboardRank}` : '—';
    case 'topAgent': return o.session?.topAgent ?? '—';
    default: return '—';
  }
}

function tone(key, o) {
  const s = (v) => (v > 0 ? 'is-up' : v < 0 ? 'is-down' : '');
  if (key === 'sessionRR') return s(o.session?.rr);
  if (key === 'lastGame') return o.lastGame?.result === 'win' ? 'is-up' : o.lastGame?.result === 'loss' ? 'is-down' : '';
  return '';
}

const on = (cfg, key) => cfg.stats.some((s) => s.key === key && s.on);
const shown = (cfg, exclude = []) => cfg.stats.filter((s) => s.on && !exclude.includes(s.key)).map((s) => s.key);

function rankIcon(o, cls = 'ov-icon') {
  return o.icon
    ? html`<img class="${cls}" src="${o.icon}" alt="" draggable="false">`
    : html`<svg class="${cls} ov-icon--fallback" viewBox="-6 -6 52 52" aria-hidden="true"><path d="M20 3 35 11.5v17L20 37 5 28.5v-17z" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>`;
}
const bar = (o) => html`<div class="ov-bar"><i data-ov-bar style="transform:scaleX(${o.progress ?? 0})"></i></div>`;
const delta = (o) => (Number.isFinite(o.lastChange) ? html`<span class="ov-delta ${o.lastChange >= 0 ? 'is-up' : 'is-down'}">${signed(o.lastChange)}</span>` : '');

// ── templates ──────────────────────────────────────────────────────────────
export const TEMPLATES = {
  // 1. Minimal rank indicator: a compact pill.
  pip: {
    name: 'Pip',
    blurb: 'Minimal rank indicator. A slim pill with your rank and RR.',
    size: { w: 280 },
    stats: [{ key: 'rank' }, { key: 'rr' }, { key: 'lastGame', on: false }],
    style: { radius: 60, font: 'condensed', fontSize: 18, iconSize: 34, padding: 6, gap: 10, shadow: 16 },
    render: (o, c) => html`
      <div class="ov-box t-pip">
        ${on(c, 'rank') ? html`${rankIcon(o)}<span class="t-pip__tier">${o.tierName}</span>` : ''}
        ${on(c, 'rr') ? html`<span class="t-pip__rr"><b data-ov-rr>${o.rr ?? '—'}</b><small>RR</small></span>` : ''}
        ${on(c, 'lastGame') ? html`<span class="t-pip__last ${tone('lastGame', o)}">${value('lastGame', o)}</span>` : ''}
      </div>`,
  },

  // 2. Horizontal competitive statistics bar: angled segments.
  strip: {
    name: 'Strip',
    blurb: 'Horizontal stats bar with angled segments. Fits above or below gameplay.',
    size: { w: 760 }, resizable: true, position: { x: 580, y: 24 },
    stats: [{ key: 'rank' }, { key: 'rr' }, { key: 'record' }, { key: 'kd' }, { key: 'hs' }, { key: 'session' },
      { key: 'sessionRR', on: false }, { key: 'winrate', on: false }, { key: 'peak', on: false }, { key: 'acs', on: false }, { key: 'lastGame', on: false }],
    style: { radius: 4, font: 'condensed', fontSize: 17, iconSize: 30, padding: 9, gap: 0, shadow: 18 },
    render: (o, c) => html`
      <div class="ov-box t-strip">
        ${on(c, 'rank') ? html`<div class="t-strip__lead">${rankIcon(o)}<span>${o.tierName}</span></div>` : ''}
        ${shown(c, ['rank']).map((k) => html`
          <div class="t-strip__seg"><span class="ov-lbl">${SHORT[k]}</span><span class="ov-val ${tone(k, o)}">${value(k, o)}</span></div>`)}
      </div>`,
  },

  // 3. Vertical statistics panel: header + dotted-leader list.
  column: {
    name: 'Column',
    blurb: 'Vertical stats panel with a rank header and a tidy list. Great at the side of the screen.',
    size: { w: 270 }, position: { x: 1610, y: 300 },
    stats: [{ key: 'name', on: false }, { key: 'rank' }, { key: 'rr' }, { key: 'progress' }, { key: 'peak' }, { key: 'winrate' },
      { key: 'record', on: false }, { key: 'kd' }, { key: 'hs' }, { key: 'acs', on: false }, { key: 'session' }, { key: 'sessionRR' }, { key: 'lastGame', on: false }, { key: 'leaderboard', on: false }],
    style: { radius: 14, fontSize: 15, iconSize: 56, padding: 16, gap: 10 },
    render: (o, c) => html`
      <div class="ov-box t-col">
        ${on(c, 'name') ? html`<div class="t-col__name">${o.name}<span>#${o.tag}</span></div>` : ''}
        ${on(c, 'rank') ? html`
          <div class="t-col__head">${rankIcon(o)}<div>
            <div class="t-col__tier">${o.tierName}</div>
            ${on(c, 'rr') ? html`<div class="t-col__rr"><b data-ov-rr>${o.rr ?? '—'}</b> RR ${delta(o)}</div>` : ''}
          </div></div>` : ''}
        ${on(c, 'progress') && o.progress !== null ? bar(o) : ''}
        <dl class="t-col__list">
          ${shown(c, on(c, 'rank') ? ['name', 'rank', 'rr', 'progress'] : ['name', 'rank', 'progress']).map((k) => html`
            <div><dt>${SHORT[k]}</dt><dd class="${tone(k, o)}">${value(k, o)}</dd></div>`)}
        </dl>
      </div>`,
  },

  // 4. Circular RR progress indicator.
  orbit: {
    name: 'Orbit',
    blurb: 'Circular RR ring around your rank icon. Fills as you climb to the next rank.',
    size: { w: 220 }, position: { x: 64, y: 760 },
    stats: [{ key: 'rank' }, { key: 'progress' }, { key: 'rr' }, { key: 'lastGame' }, { key: 'peak', on: false }],
    style: { radius: 28, iconSize: 84, fontSize: 16, padding: 18, gap: 6, bgOpacity: 0.8 },
    render: (o, c) => html`
      <div class="ov-box t-orbit">
        <div class="t-orbit__ring">
          ${on(c, 'progress') ? html`
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle class="t-orbit__track" cx="60" cy="60" r="54"/>
              <circle class="t-orbit__fill" data-ov-ring cx="60" cy="60" r="54" pathLength="100" style="stroke-dashoffset:${100 - (o.progress ?? 0) * 100}"/>
            </svg>` : ''}
          ${on(c, 'rank') ? rankIcon(o) : ''}
        </div>
        ${on(c, 'rr') ? html`<div class="t-orbit__rr"><b data-ov-rr>${o.rr ?? '—'}</b><small>RR</small></div>` : ''}
        ${on(c, 'rank') ? html`<div class="t-orbit__tier">${o.tierName}</div>` : ''}
        ${on(c, 'lastGame') && o.lastGame ? html`<div class="t-orbit__meta ${tone('lastGame', o)}">Last game ${value('lastGame', o)}</div>` : ''}
        ${on(c, 'peak') ? html`<div class="t-orbit__meta">Peak · ${value('peak', o)}</div>` : ''}
      </div>`,
  },

  // 5. Competitive performance card.
  dossier: {
    name: 'Dossier',
    blurb: 'Performance card: Riot ID, rank, RR bar, a stat grid and your last game.',
    size: { w: 360 },
    stats: [{ key: 'name' }, { key: 'rank' }, { key: 'rr' }, { key: 'progress' }, { key: 'kd' }, { key: 'hs' }, { key: 'winrate' }, { key: 'acs' },
      { key: 'record', on: false }, { key: 'peak', on: false }, { key: 'session', on: false }, { key: 'sessionRR', on: false }, { key: 'leaderboard', on: false }, { key: 'lastGame' }],
    style: { radius: 16, iconSize: 64, fontSize: 15, padding: 18, gap: 12 },
    render: (o, c) => html`
      <div class="ov-box t-dos">
        <header class="t-dos__head">
          ${on(c, 'name') ? html`<span class="t-dos__name">${o.name}<em>#${o.tag}</em></span>` : html`<span></span>`}
          <span class="t-dos__badge">Competitive</span>
        </header>
        ${on(c, 'rank') ? html`
          <div class="t-dos__rank">${rankIcon(o)}<div class="t-dos__rank-body">
            <div class="t-dos__tier">${o.tierName}</div>
            ${on(c, 'rr') ? html`<div class="t-dos__rr"><b data-ov-rr>${o.rr ?? '—'}</b> RR ${delta(o)}</div>` : ''}
            ${on(c, 'progress') && o.progress !== null ? bar(o) : ''}
          </div></div>` : ''}
        <div class="t-dos__grid">
          ${shown(c, ['name', 'rank', 'rr', 'progress', 'lastGame']).map((k) => html`
            <div><span class="ov-lbl">${SHORT[k]}</span><span class="ov-val ${tone(k, o)}">${value(k, o)}</span></div>`)}
        </div>
        ${on(c, 'lastGame') && o.lastGame ? html`
          <footer class="t-dos__foot">
            <span class="t-dos__res t-dos__res--${o.lastGame.result}">${RES[o.lastGame.result] ?? '?'}</span>
            <span>${o.lastGame.agent} · ${o.lastGame.map}</span>
            <span class="ov-num">${o.lastGame.k}/${o.lastGame.d}/${o.lastGame.a}</span>
            <span class="ov-num ${tone('lastGame', o)}">${Number.isFinite(o.lastGame.rr) ? `${signed(o.lastGame.rr)} RR` : ''}</span>
          </footer>` : ''}
      </div>`,
  },

  // 6. Webcam statistics footer.
  ledge: {
    name: 'Ledge',
    blurb: 'Thin footer that sits under your webcam. Set its width to match your camera.',
    size: { w: 480 }, resizable: true, position: { x: 1400, y: 980 },
    stats: [{ key: 'rank' }, { key: 'rr' }, { key: 'session' }, { key: 'sessionRR' }, { key: 'kd' }, { key: 'hs', on: false },
      { key: 'record', on: false }, { key: 'winrate', on: false }, { key: 'peak', on: false }, { key: 'lastGame', on: false }],
    style: { radius: 0, font: 'condensed', fontSize: 15, iconSize: 28, padding: 8, gap: 14, borderWidth: 0, shadow: 12 },
    render: (o, c) => html`
      <div class="ov-box t-ledge">
        ${on(c, 'rank') ? html`<div class="t-ledge__rank">${rankIcon(o)}<span>${o.tierName}</span></div>` : ''}
        ${on(c, 'rr') ? html`<div class="t-ledge__rr"><b data-ov-rr>${o.rr ?? '—'}</b><small>RR</small></div>` : ''}
        <div class="t-ledge__stats">
          ${shown(c, ['rank', 'rr']).map((k) => html`<span><em>${SHORT[k]}</em> <b class="${tone(k, o)}">${value(k, o)}</b></span>`)}
        </div>
      </div>`,
  },

  // 7. Floating rank badge: a hex medal that gently floats.
  medal: {
    name: 'Medal',
    blurb: 'Floating hex badge with your rank and an RR ribbon. Drifts gently on screen.',
    size: { w: 190 }, position: { x: 1700, y: 64 },
    stats: [{ key: 'rank' }, { key: 'rr' }, { key: 'progress', on: false }, { key: 'name', on: false }, { key: 'peak', on: false }],
    style: { radius: 8, iconSize: 96, fontSize: 16, padding: 16, gap: 8, glow: 14, font: 'display', bgOpacity: 0.9 },
    render: (o, c) => html`
      <div class="t-medal">
        <div class="t-medal__float">
          <div class="ov-box t-medal__badge">${rankIcon(o)}</div>
          ${on(c, 'rank') ? html`<div class="t-medal__tier">${o.tierName}</div>` : ''}
          ${on(c, 'rr') ? html`<div class="t-medal__ribbon"><b data-ov-rr>${o.rr ?? '—'}</b> RR</div>` : ''}
          ${on(c, 'progress') && o.progress !== null ? bar(o) : ''}
          ${on(c, 'name') ? html`<div class="t-medal__sub">${o.name}</div>` : ''}
          ${on(c, 'peak') ? html`<div class="t-medal__sub">Peak ${value('peak', o)}</div>` : ''}
        </div>
      </div>`,
  },

  // 8. Recent match timeline: wins rise above the line, losses drop below.
  tally: {
    name: 'Tally',
    blurb: 'Your last 10 games as a timeline. Wins rise, losses drop, bar size = RR.',
    size: { w: 440 }, resizable: true, position: { x: 64, y: 64 },
    stats: [{ key: 'recent' }, { key: 'rank' }, { key: 'rr' }],
    style: { radius: 12, fontSize: 14, iconSize: 26, padding: 14, gap: 6, font: 'condensed' },
    render: (o, c) => {
      const w = o.recent.filter((r) => r.result === 'win').length;
      const l = o.recent.filter((r) => r.result === 'loss').length;
      return html`
        <div class="ov-box t-tally">
          <div class="t-tally__head">
            <span class="ov-lbl">Last ${o.recent.length}</span>
            <span class="t-tally__wl"><b class="is-up">${w}W</b> <b class="is-down">${l}L</b></span>
            ${on(c, 'rank') ? html`<span class="t-tally__rank">${rankIcon(o)}${o.tierName}</span>` : ''}
            ${on(c, 'rr') ? html`<span class="t-tally__rr"><b data-ov-rr>${o.rr ?? '—'}</b> RR</span>` : ''}
          </div>
          ${on(c, 'recent') ? html`
            <div class="t-tally__bars">
              ${o.recent.map((r, i) => {
                const h = Number.isFinite(r.rr) ? Math.max(0.25, Math.min(1, Math.abs(r.rr) / 30)) : 0.5;
                return html`<i class="t-tally__bar t-tally__bar--${r.result} ${i === o.recent.length - 1 ? 'is-latest' : ''}" style="--h:${h}" title="${Number.isFinite(r.rr) ? signed(r.rr) : ''}"></i>`;
              })}
            </div>` : ''}
        </div>`;
    },
  },

  // 9. Animated esports scoreboard: session score like a broadcast.
  broadcast: {
    name: 'Broadcast',
    blurb: 'Esports-style scoreboard: wins vs losses like a match score, rank in the middle.',
    size: { w: 560 }, position: { x: 680, y: 24 },
    stats: [{ key: 'session' }, { key: 'rank' }, { key: 'rr' }, { key: 'sessionRR' }, { key: 'kd' }, { key: 'hs', on: false }],
    style: { radius: 6, font: 'display', fontSize: 16, iconSize: 52, padding: 0, gap: 0, shadow: 30 },
    render: (o, c) => {
      const src = o.session ? { w: o.session.wins, l: o.session.losses, label: 'Session' }
        : o.wins !== null ? { w: o.wins, l: o.losses, label: 'This act' } : null;
      const foot = shown(c, ['session', 'rank', 'rr']);
      return html`
        <div class="ov-box t-cast">
          <div class="t-cast__score">
            ${on(c, 'session') ? html`<div class="t-cast__side t-cast__side--w"><span>Wins</span><b>${src ? src.w : '—'}</b></div>` : ''}
            <div class="t-cast__mid">
              ${on(c, 'rank') ? rankIcon(o) : ''}
              <div>
                ${on(c, 'rank') ? html`<div class="t-cast__tier">${o.tierName}</div>` : ''}
                ${on(c, 'rr') ? html`<div class="t-cast__rr"><b data-ov-rr>${o.rr ?? '—'}</b> RR</div>` : ''}
              </div>
            </div>
            ${on(c, 'session') ? html`<div class="t-cast__side t-cast__side--l"><b>${src ? src.l : '—'}</b><span>Losses</span></div>` : ''}
          </div>
          ${foot.length || (on(c, 'session') && src) ? html`
            <div class="t-cast__foot">
              ${on(c, 'session') && src ? html`<span class="t-cast__label">${src.label}</span>` : ''}
              ${foot.map((k) => html`<span><em>${SHORT[k]}</em> <b class="${tone(k, o)}">${value(k, o)}</b></span>`)}
            </div>` : ''}
          <i class="t-cast__sweep" aria-hidden="true"></i>
        </div>`;
    },
  },

  // 10. Stream session summary.
  recap: {
    name: 'Recap',
    blurb: 'Stream session summary: net RR, record, K/D, HS% and most played agent.',
    size: { w: 400 }, position: { x: 760, y: 340 },
    stats: [{ key: 'sessionRR' }, { key: 'session' }, { key: 'kd' }, { key: 'hs' }, { key: 'topAgent' }, { key: 'rank' }],
    style: { radius: 18, fontSize: 16, iconSize: 40, padding: 22, gap: 14 },
    render: (o, c) => {
      const s = o.session;
      if (!s) {
        return html`<div class="ov-box t-recap"><div class="t-recap__title">Session recap</div><p class="t-recap__empty">No session running yet.</p></div>`;
      }
      const rows = [
        on(c, 'session') && ['Record', `${s.wins}W ${s.losses}L${s.draws ? ` ${s.draws}D` : ''}`],
        on(c, 'session') && ['Games', String(s.games)],
        on(c, 'kd') && ['K/D', n2(s.kd)],
        on(c, 'hs') && ['Headshot %', pct(s.hs)],
        on(c, 'topAgent') && ['Most played', s.topAgent ?? '—'],
      ].filter(Boolean);
      return html`
        <div class="ov-box t-recap">
          <div class="t-recap__title">Session recap</div>
          ${on(c, 'sessionRR') ? html`
            <div class="t-recap__hero ${tone('sessionRR', o)}"><b>${value('sessionRR', o)}</b><span>RR${s.rrPartial ? ' (partial)' : ''}</span></div>` : ''}
          <dl class="t-recap__rows">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
          ${on(c, 'rank') ? html`<div class="t-recap__rank">${rankIcon(o)}<span>Now ${o.tierName}${o.rr !== null ? html` · <b data-ov-rr>${o.rr}</b> RR` : ''}</span></div>` : ''}
        </div>`;
    },
  },
};
