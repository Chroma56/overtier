// Rank progression chart: one line, the player's position on the visible ladder
// after each ranked match. SVG, no libraries. Hover/arrow keys show details, and
// a table view gives the same data as text.

import { html, mount, timeAgo } from '../core/dom.js';
import { ladderPosition, signed, IMMORTAL_TIER } from '../shared/stats.js';
import { tierName } from '../shared/ranks.js';

const H = 220;
const M = { top: 14, right: 18, bottom: 26, left: 88 };

/**
 * @param {HTMLElement} root   container element
 * @param {Array} history      [{matchId, date, tier, tierName, rr, change}] oldest → newest
 * @returns {() => void} cleanup
 */
export function rankChart(root, history) {
  const points = history
    .map((h) => ({ h, pos: ladderPosition(h.tier, h.rr) }))
    .filter((p) => p.pos !== null);

  if (points.length < 2) {
    mount(root, html`<p class="chart-empty muted">Play a few ranked games and your rank graph will appear here.</p>`);
    return () => {};
  }

  mount(root, html`
    <div class="chart" data-chart tabindex="0" role="img"
      aria-label="${summary(points)} Use left and right arrow keys to step through matches.">
      <div data-svg></div>
      <div class="chart__tip" data-tip hidden></div>
    </div>
    <div class="chart-table" data-table hidden>
      <table>
        <caption class="sr-only">Rank after each ranked match, oldest first</caption>
        <thead><tr><th scope="col">Match</th><th scope="col">Rank</th><th scope="col">RR</th><th scope="col">Change</th></tr></thead>
        <tbody>${points.map((p, i) => html`<tr><td>${i + 1} · ${timeAgo(p.h.date)}</td><td>${p.h.tierName ?? tierName(p.h.tier)}</td><td class="num">${p.h.rr ?? '—'}</td><td class="num">${signed(p.h.change)}</td></tr>`)}</tbody>
      </table>
    </div>
  `);

  const chartEl = root.querySelector('[data-chart]');
  const svgHost = root.querySelector('[data-svg]');
  const tip = root.querySelector('[data-tip]');
  let geo = null;
  let active = -1;

  function draw() {
    const W = Math.max(280, chartEl.clientWidth);
    const iw = W - M.left - M.right;
    const ih = H - M.top - M.bottom;

    const vals = points.map((p) => p.pos);
    let lo = Math.floor(Math.min(...vals) / 100) * 100;
    let hi = Math.ceil((Math.max(...vals) + 1) / 100) * 100;
    if (hi - lo < 200) hi = lo + 200;
    const x = (i) => M.left + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
    const y = (v) => M.top + ih - ((v - lo) / (hi - lo)) * ih;
    geo = { x, y, W };

    const grid = [];
    for (let v = lo; v <= hi; v += 100) grid.push(v);
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.pos).toFixed(1)}`).join('');
    const area = `${line}L${x(points.length - 1).toFixed(1)},${(M.top + ih).toFixed(1)}L${x(0).toFixed(1)},${(M.top + ih).toFixed(1)}Z`;
    const last = points.length - 1;

    mount(svgHost, html`
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
        <defs>
          <linearGradient id="rank-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="var(--accent)" stop-opacity="0.16"/>
            <stop offset="1" stop-color="var(--accent)" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${grid.map((v) => html`
          <line class="chart__grid" x1="${M.left}" x2="${W - M.right}" y1="${y(v)}" y2="${y(v)}"/>
          ${v < hi ? html`<text class="chart__ylabel" x="${M.left - 10}" y="${y(v) - 4}" text-anchor="end">${bandLabel(v)}</text>` : ''}`)}
        <path d="${area}" fill="url(#rank-area)"/>
        <path class="chart__line" d="${line}"/>
        <line class="chart__cross" data-cross x1="0" x2="0" y1="${M.top}" y2="${M.top + ih}" visibility="hidden"/>
        <circle class="chart__dot" data-dot r="5" visibility="hidden"/>
        <circle class="chart__end" cx="${x(last)}" cy="${y(points[last].pos)}" r="4.5"/>
        <text class="chart__xlabel" x="${M.left}" y="${H - 6}">${points.length - 1} ${points.length === 2 ? 'game' : 'games'} ago</text>
        <text class="chart__xlabel" x="${W - M.right}" y="${H - 6}" text-anchor="end">Latest</text>
      </svg>`);
    if (active >= 0) show(active);
  }

  function show(i) {
    active = Math.max(0, Math.min(points.length - 1, i));
    const p = points[active];
    const cx = geo.x(active), cy = geo.y(p.pos);
    const cross = svgHost.querySelector('[data-cross]');
    const dot = svgHost.querySelector('[data-dot]');
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('visibility', 'visible');

    const ch = p.h.change;
    mount(tip, html`
      <div class="chart__tip-rank">${p.h.tierName ?? tierName(p.h.tier)} <span class="num">${p.h.rr ?? '—'} RR</span></div>
      <div class="chart__tip-meta"><span class="num ${ch > 0 ? 'is-up' : ch < 0 ? 'is-down' : ''}">${signed(ch)} RR</span> · ${timeAgo(p.h.date)}</div>`);
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(geo.W - tw - 4, Math.max(4, cx - tw / 2))}px`;
    tip.style.top = `${Math.max(0, cy - tip.offsetHeight - 14)}px`;
  }

  function hide() {
    active = -1;
    tip.hidden = true;
    svgHost.querySelector('[data-cross]')?.setAttribute('visibility', 'hidden');
    svgHost.querySelector('[data-dot]')?.setAttribute('visibility', 'hidden');
  }

  const onMove = (e) => {
    const rect = chartEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const iw = geo.W - M.left - M.right;
    show(Math.round(((px - M.left) / iw) * (points.length - 1)));
  };
  const onKey = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      show(active < 0 ? points.length - 1 : active + (e.key === 'ArrowRight' ? 1 : -1));
    } else if (e.key === 'Escape') hide();
  };

  chartEl.addEventListener('pointermove', onMove);
  chartEl.addEventListener('pointerleave', hide);
  chartEl.addEventListener('keydown', onKey);
  chartEl.addEventListener('blur', hide);

  const ro = new ResizeObserver(() => draw());
  ro.observe(chartEl);
  draw();

  return () => ro.disconnect();
}

/** Toggle between the chart and its table. */
export function toggleChartTable(root, showTable) {
  root.querySelector('[data-chart]').hidden = showTable;
  root.querySelector('[data-table]').hidden = !showTable;
}

// Below Immortal each gridline is a rank floor ("Diamond 2"). Immortal and above use
// one continuous RR scale, so those lines show the RR value instead ("Imm+ 300 RR").
function bandLabel(pos) {
  const tier = pos / 100 + 3;
  if (tier < IMMORTAL_TIER) return tierName(tier);
  const rr = pos - (IMMORTAL_TIER - 3) * 100;
  return rr === 0 ? 'Immortal' : `Imm+ ${rr} RR`;
}

function summary(points) {
  const first = points[0].h, last = points.at(-1).h;
  return `Rank over the last ${points.length} ranked matches, from ${first.tierName ?? tierName(first.tier)} ${first.rr} RR to ${last.tierName ?? tierName(last.tier)} ${last.rr} RR.`;
}
