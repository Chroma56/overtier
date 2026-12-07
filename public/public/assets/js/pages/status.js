import { html, mount, icon, $, timeAgo } from '../core/dom.js';
import { api } from '../core/api.js';
import { toast } from '../core/toast.js';

const STATE = {
  operational: { label: 'Operational', cls: 'ok' },
  degraded: { label: 'Degraded', cls: 'warn' },
  outage: { label: 'Outage', cls: 'bad' },
  unknown: { label: 'Unknown', cls: 'muted' },
  not_configured: { label: 'Not set up yet', cls: 'muted' },
};

const OVERALL_TEXT = {
  operational: 'All configured systems operational',
  degraded: 'Some systems are degraded',
  outage: 'Part of the service is down',
};

export function render(page) {
  let last = null;      // last successful result
  let lastOkAt = null;  // when we last reached the backend

  mount(page, html`
    <header class="page__head">
      <div>
        <span class="eyebrow">System</span>
        <h1>Status</h1>
        <p>Live health of every part of Overtier. Checks run every 60 seconds while this page is open.</p>
      </div>
      <button type="button" class="btn" data-refresh>${icon('refresh')} Check now</button>
    </header>
    <div data-body>${skeleton()}</div>
  `);

  const body = $('[data-body]', page);

  async function load({ manual = false } = {}) {
    try {
      last = await api.get('/api/health');
      lastOkAt = new Date().toISOString();
      draw(null);
      if (manual) toast.success('Status refreshed');
    } catch (err) {
      draw(err);
      if (manual) toast.error('Could not reach the backend', err.message);
    }
  }

  function draw(error) {
    const overall = error ? 'outage' : last.overall;
    mount(body, html`
      <div class="status-banner status-banner--${STATE[overall].cls}" role="status">
        <span class="dot ${error ? '' : 'dot--live'}"></span>
        <div>
          <strong>${error ? 'Backend unreachable' : OVERALL_TEXT[overall]}</strong>
          <div class="muted">${error
            ? html`${error.message} ${lastOkAt ? html`Last successful check ${timeAgo(lastOkAt)}. Showing the last known results.` : ''}`
            : html`Checked ${timeAgo(last.checkedAt)}${last.cached ? ' (cached)' : ''}.`}</div>
        </div>
      </div>

      ${last ? html`
        <ul class="services card">
          ${last.services.map((s) => html`
            <li class="service">
              <div>
                <div class="service__name">${s.name}</div>
                <div class="service__detail muted">${s.detail}</div>
              </div>
              <div class="service__state">
                ${Number.isFinite(s.latencyMs) ? html`<span class="num muted">${s.latencyMs} ms</span>` : ''}
                <span class="badge status--${STATE[s.state]?.cls ?? 'muted'}"><span class="dot"></span>${STATE[s.state]?.label ?? s.state}</span>
              </div>
            </li>`)}
        </ul>
        <section class="card incidents">
          <h2 class="card__title">Known incidents</h2>
          ${last.incidents?.length
            ? html`<ul>${last.incidents.map((i) => html`<li>${i.title}</li>`)}</ul>`
            : html`<p class="muted">No known incidents.</p>`}
        </section>` : html`
        <div class="card empty-inline">
          <p class="muted">Run the site through Cloudflare (see the setup guide) to see live checks. A local preview has no backend.</p>
        </div>`}
    `);
  }

  load();
  const timer = setInterval(load, 60000);
  const onClick = (e) => { if (e.target.closest('[data-refresh]')) load({ manual: true }); };
  page.addEventListener('click', onClick);
  return () => clearInterval(timer);
}

function skeleton() {
  return html`
    <div class="skel" style="height:64px;border-radius:14px"></div>
    <div class="card" style="margin-top:16px;display:grid;gap:18px">
      ${[1, 2, 3, 4, 5, 6].map(() => html`<div class="row" style="justify-content:space-between"><div style="display:grid;gap:6px;flex:1"><div class="skel" style="width:40%;height:12px"></div><div class="skel" style="width:60%;height:10px"></div></div><div class="skel" style="width:96px;height:22px;border-radius:99px"></div></div>`)}
    </div>`;
}
