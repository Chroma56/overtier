import { html, mount, icon, $, timeAgo } from '../core/dom.js';
import { loadDashboard } from '../core/player-data.js';
import { account } from '../core/account.js';
import { describeError } from '../core/errors.js';
import { loadTiers } from '../core/tiers.js';
import { toast } from '../core/toast.js';
import { aggregateMatches, netRR, signed } from '../shared/stats.js';
import { tierName } from '../shared/ranks.js';
import { rankChart, toggleChartTable } from '../components/rank-chart.js';

// States you can preview while no real account can be connected (Phase 2).
const PREVIEWS = [
  ['demo', 'Demo stats'],
  ['loading', 'Loading'],
  ['no_account', 'No account connected'],
  ['not_found', 'Player not found'],
  ['no_rank', 'No rank yet'],
  ['invalid_key', 'Invalid API key'],
  ['rate_limited', 'Rate limited (stale data)'],
  ['upstream_down', 'Provider down (stale data)'],
];

const REGION_LABEL = { eu: 'Europe', na: 'North America', ap: 'Asia Pacific', kr: 'Korea', br: 'Brazil', latam: 'Latin America' };

export function render(page) {
  const params = new URLSearchParams(location.search);
  // ?preview=… shows the labelled demo player; without it the connected account is used.
  let preview = PREVIEWS.some(([v]) => v === params.get('preview')) ? params.get('preview') : null;
  const demoMode = preview !== null;
  const connected = account.get();
  let cleanupChart = () => {};
  let loadId = 0;

  mount(page, html`
    <header class="page__head">
      <div>
        <span class="eyebrow">Overview</span>
        <h1>Dashboard</h1>
        <p>Your competitive rank, session and recent form, from verified match data.</p>
      </div>
      <div class="row" data-head-actions></div>
    </header>

    ${demoMode ? html`
    <div class="demo-bar card" role="note">
      <span class="badge badge--demo">Demo mode</span>
      <p>You're looking at a <strong>fictional player</strong>. ${connected
        ? html`<a class="link" href="/dashboard">Back to ${connected.name}#${connected.tag}</a>`
        : html`<a class="link" href="/settings#account">Connect your account</a> to see your own stats.`}</p>
      <label class="demo-bar__preview">
        <span class="field__hint">Preview state</span>
        <select class="select" data-preview aria-label="Preview a dashboard state">
          ${PREVIEWS.map(([v, label]) => html`<option value="${v}" ${v === preview ? html`selected` : ''}>${label}</option>`)}
        </select>
      </label>
    </div>` : ''}

    <div data-body></div>
  `);

  const body = $('[data-body]', page);
  const headActions = $('[data-head-actions]', page);

  async function load({ manual = false } = {}) {
    const id = ++loadId;
    cleanupChart();
    mount(headActions, html``);
    mount(body, skeleton());
    try {
      const data = await loadDashboard({ preview });
      if (id !== loadId) return;
      await draw(data, data.stale?.reason ?? null);
      if (manual) toast.success('Stats refreshed', data.source === 'demo' ? 'Demo data reloaded.' : 'Shared cache updates at most once a minute.');
    } catch (err) {
      if (id !== loadId) return;
      if (err?.lastKnown) await draw(err.lastKnown, err.code);
      else drawError(err?.code ?? 'unknown');
    }
  }

  async function draw(d, staleCode = null) {
    const tiers = await loadTiers(); // null when the assets API is unreachable (e.g. local preview)
    const agg = aggregateMatches(d.matches);
    const sessionMatches = d.session?.startedAt ? d.matches.filter((m) => m.startedAt >= d.session.startedAt) : [];
    const sess = aggregateMatches(sessionMatches);
    const sessRR = netRR(sessionMatches.map((m) => m.matchId), d.history);
    const historyById = new Map(d.history.map((h) => [h.matchId, h]));
    const rank = d.rank;
    const ranked = rank.tier >= 3;
    const showProgress = ranked && rank.tier < 24 && Number.isFinite(rank.rr);
    const toNext = showProgress ? Math.max(0, 100 - rank.rr) : null;
    const placementsLeft = rank.gamesNeededForRating > 0 ? rank.gamesNeededForRating : 0;

    mount(headActions, html`
      <span class="badge ${d.source === 'demo' ? 'badge--demo' : 'badge--accent'}">${d.source === 'demo' ? 'Demo data' : 'Live'}</span>
      <span class="muted updated">Updated ${timeAgo(d.fetchedAt)}</span>
      <button type="button" class="btn" data-refresh>${icon('refresh')} Refresh</button>
    `);

    const stale = staleCode ? describeError(staleCode) : null;

    mount(body, html`
      ${stale ? html`
        <div class="alert alert--${stale.tone}" role="status">
          ${icon('alert', 'alert__icon')}
          <div><strong>${stale.title}.</strong> ${stale.message} <span class="muted">Showing stats from ${timeAgo(d.stale.since)}.</span></div>
        </div>` : ''}
      ${d.partial ? html`
        <div class="alert alert--warning" role="status">
          ${icon('info', 'alert__icon')}
          <div><strong>Some data is temporarily missing.</strong> Your rank is up to date, but match history or RR history couldn't be loaded. It will fill in on the next refresh.</div>
        </div>` : ''}

      <div class="dash ${stale ? 'is-stale' : ''}">
        <section class="card card--tick player" aria-label="Player and rank">
          <div class="player__id">
            <div class="player__avatar" aria-hidden="true">${d.account.name.slice(0, 1).toUpperCase()}</div>
            <div>
              <div class="player__name">${d.account.name}<span class="player__tag">#${d.account.tag}</span></div>
              <div class="player__meta muted">${REGION_LABEL[d.account.region] ?? d.account.region} · ${d.account.platform === 'console' ? 'Console' : 'PC'}${Number.isFinite(d.account.level) ? html` · Level ${d.account.level}` : ''}</div>
            </div>
          </div>

          <div class="rank">
            ${emblem(tiers, rank.tier, 'rank__icon')}
            <div class="rank__body">
              <span class="eyebrow">Current rank</span>
              <div class="rank__name">${rank.tierName ?? tierName(rank.tier)}</div>
              <div class="rank__rr">
                <span class="num rank__rr-value">${Number.isFinite(rank.rr) ? rank.rr : '—'}</span><span class="rank__rr-unit">RR</span>
                ${Number.isFinite(rank.lastChange) ? html`<span class="delta ${rank.lastChange >= 0 ? 'is-up' : 'is-down'} num">${signed(rank.lastChange)} last game</span>` : ''}
              </div>
              ${showProgress ? html`
                <div class="rank__bar" role="progressbar" aria-label="Progress to next rank" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${rank.rr}"><i style="transform:scaleX(${Math.min(100, rank.rr) / 100})"></i></div>
                <div class="muted rank__next">${toNext} RR to ${tierName(rank.tier + 1)}</div>` : ''}
              ${placementsLeft ? html`<div class="muted rank__next">${placementsLeft} placement ${placementsLeft === 1 ? 'game' : 'games'} left</div>` : ''}
              ${rank.leaderboardRank ? html`<div class="muted rank__next">Leaderboard #${rank.leaderboardRank}</div>` : ''}
            </div>
          </div>

          <div class="peak">
            <span class="eyebrow">Peak rank</span>
            ${d.peak ? html`
              <div class="peak__row">${emblem(tiers, d.peak.tier, 'peak__icon')}<div><div class="peak__name">${d.peak.tierName ?? tierName(d.peak.tier)}</div><div class="muted peak__season">${d.peak.season ? `Season ${d.peak.season.toUpperCase()}` : ''}</div></div></div>`
              : html`<div class="muted">Not available</div>`}
          </div>
        </section>

        <section class="tiles" aria-label="Key statistics">
          ${tile('Win rate', d.season?.games ? pct(d.season.wins / d.season.games * 100) : '—',
            d.season?.games ? `${d.season.wins}W ${d.season.games - d.season.wins}L this act` : 'No games this act')}
          ${tile('Average K/D', kdText(agg.kd), agg.kd.perfect
            ? `${agg.kills} kills · no deaths · last ${agg.games}`
            : `${agg.kills} kills · ${agg.deaths} deaths · last ${agg.games}`)}
          ${tile('Headshot %', agg.headshotPct === null ? '—' : pct(agg.headshotPct), `Of all hits · last ${agg.games} games`)}
          ${tile('Session', d.session?.active ? html`<span class="num">${sess.wins}W ${sess.losses}L</span>` : '—',
            d.session?.active
              ? html`<span class="${sessRR.value > 0 ? 'is-up' : sessRR.value < 0 ? 'is-down' : ''}">${sessRR.value === null ? 'RR —' : `${signed(sessRR.value)} RR`}</span>${sessRR.complete ? '' : ' (partial)'} · started ${timeAgo(d.session.startedAt)}`
              : d.source === 'live' ? 'Session tracking arrives in Phase 7' : 'No session running', true)}
        </section>

        <section class="card chart-card" aria-labelledby="chart-title">
          <div class="card__head">
            <h2 class="card__title" id="chart-title">Rank progression</h2>
            <div class="seg seg--sm" role="radiogroup" aria-label="Chart view">
              <label><input type="radio" name="chart-view" value="chart" checked><span>Graph</span></label>
              <label><input type="radio" name="chart-view" value="table"><span>Table</span></label>
            </div>
          </div>
          <div data-chart-root></div>
        </section>

        <section class="card agents" aria-labelledby="agents-title">
          <div class="card__head"><h2 class="card__title" id="agents-title">Most played agents</h2><span class="muted small">Last ${agg.games}</span></div>
          ${agg.topAgents.length ? html`
            <ol class="agents__list">
              ${agg.topAgents.slice(0, 4).map((a) => html`
                <li class="agent">
                  <span class="agent__badge" aria-hidden="true">${a.agent.slice(0, 2)}</span>
                  <div class="agent__body">
                    <div class="agent__top"><strong>${a.agent}</strong><span class="num muted">${a.games} ${a.games === 1 ? 'game' : 'games'}</span></div>
                    <div class="agent__bar" aria-hidden="true"><i style="transform:scaleX(${a.games / agg.topAgents[0].games})"></i></div>
                    <div class="agent__meta muted"><span class="num">${pct(a.winRate)}</span> win · <span class="num">${kdText(a.kd)}</span> K/D${a.kd.perfect ? ' (no deaths)' : ''}</div>
                  </div>
                </li>`)}
            </ol>` : html`<p class="muted">No recent matches.</p>`}
        </section>

        <section class="card matches" aria-labelledby="matches-title">
          <div class="card__head"><h2 class="card__title" id="matches-title">Recent matches</h2>
            ${agg.bestMatch ? html`<span class="muted small">Best: ${agg.bestMatch.agent} on ${agg.bestMatch.map}, <span class="num">${Math.round(agg.bestMatch.acs)}</span> ACS</span>` : ''}
          </div>
          ${d.matches.length === 0 ? html`<p class="muted">No recent competitive matches found.</p>` : ''}
          <table class="mtable" ${d.matches.length === 0 ? html`hidden` : ''}>
            <thead><tr>
              <th scope="col"><span class="sr-only">Result</span></th><th scope="col">Map · Agent</th><th scope="col">Score</th>
              <th scope="col">K / D / A</th><th scope="col" class="hide-sm">HS%</th><th scope="col" class="hide-sm">ACS</th><th scope="col">RR</th><th scope="col" class="hide-sm">When</th>
            </tr></thead>
            <tbody>
              ${d.matches.slice(0, 10).map((m) => {
                const rounds = m.roundsWon + m.roundsLost;
                const rr = historyById.get(m.matchId)?.change ?? m.rrChange;
                const shots = m.headshots + m.bodyshots + m.legshots;
                return html`
                  <tr class="m m--${m.result}">
                    <td><span class="m__res" title="${cap(m.result)}">${m.result === 'win' ? 'W' : m.result === 'loss' ? 'L' : 'D'}</span><span class="sr-only">${cap(m.result)}</span></td>
                    <td><div class="m__map">${m.map}</div><div class="muted small">${m.agent}</div></td>
                    <td class="num">${m.roundsWon}–${m.roundsLost}</td>
                    <td class="num">${m.kills} / ${m.deaths} / ${m.assists}</td>
                    <td class="num hide-sm">${shots ? pct((m.headshots / shots) * 100) : '—'}</td>
                    <td class="num hide-sm">${rounds ? Math.round(m.score / rounds) : '—'}</td>
                    <td class="num ${rr > 0 ? 'is-up' : rr < 0 ? 'is-down' : ''}">${Number.isFinite(rr) ? signed(rr) : '—'}</td>
                    <td class="muted hide-sm">${timeAgo(m.startedAt)}</td>
                  </tr>`;
              })}
            </tbody>
          </table>
        </section>
      </div>
    `);

    cleanupChart = rankChart($('[data-chart-root]', body), d.history);
  }

  function drawError(code) {
    const e = describeError(code);
    mount(body, html`
      <div class="empty-state card">
        <span class="empty-state__icon empty-state__icon--${e.tone}">${icon(e.tone === 'info' ? 'info' : 'alert')}</span>
        <h2>${e.title}</h2>
        <p class="muted">${e.message}</p>
        <div class="row" style="justify-content:center">
          ${e.action ? html`<a class="btn btn--primary" href="${e.action.href}">${e.action.label} ${icon('arrow')}</a>` : ''}
          ${!demoMode && code === 'no_account' ? html`<a class="btn" href="/dashboard?preview=demo">Explore the demo</a>` : ''}
          ${!demoMode && code !== 'no_account' ? html`<button type="button" class="btn" data-refresh>${icon('refresh')} Try again</button>` : ''}
        </div>
      </div>
    `);
  }

  page.addEventListener('change', (e) => {
    if (e.target.matches('[data-preview]')) {
      preview = e.target.value;
      const url = new URL(location.href);
      url.searchParams.set('preview', preview);
      history.replaceState({}, '', url);
      load();
    } else if (e.target.name === 'chart-view') {
      toggleChartTable($('[data-chart-root]', body), e.target.value === 'table');
    }
  });
  page.addEventListener('click', (e) => {
    if (e.target.closest('[data-refresh]')) load({ manual: true });
  });

  load();
  return () => { loadId++; cleanupChart(); };
}

// ── helpers ────────────────────────────────────────────────────────────────
function tile(label, value, sub, raw = false) {
  return html`
    <div class="card tile">
      <span class="tile__label">${label}</span>
      <span class="tile__value ${raw ? '' : 'num'}">${value}</span>
      <span class="tile__sub muted">${sub}</span>
    </div>`;
}

function emblem(tiers, tier, cls) {
  const t = tiers?.get(tier);
  return t?.largeIcon
    ? html`<img class="${cls}" src="${t.largeIcon}" alt="" width="72" height="72" decoding="async">`
    : html`<svg class="${cls} emblem-fallback" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 35 11.5v17L20 37 5 28.5v-17z" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
}

const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '—');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// With zero deaths the ratio equals the kill count; the "no deaths" note is shown separately.
function kdText(kd) {
  if (!kd || kd.value === null) return '—';
  return kd.value.toFixed(2);
}

function skeleton() {
  const s = (w, h, extra = '') => html`<div class="skel" style="width:${w};height:${h}px;${extra}"></div>`;
  return html`
    <div class="dash" aria-busy="true" aria-label="Loading statistics">
      <div class="card player">${s('220px', 22)}<div class="row">${s('72px', 72, 'border-radius:14px')}<div class="sk-col" style="flex:1">${s('40%', 12)}${s('60%', 22)}${s('100%', 6)}</div></div></div>
      <div class="tiles">${[1, 2, 3, 4].map(() => html`<div class="card tile">${s('50%', 10)}${s('40%', 26)}${s('70%', 10)}</div>`)}</div>
      <div class="card chart-card">${s('30%', 12)}${s('100%', 200, 'margin-top:16px')}</div>
      <div class="card agents">${[1, 2, 3].map(() => html`<div class="row" style="margin-bottom:14px">${s('36px', 36, 'border-radius:8px')}<div class="sk-col" style="flex:1">${s('60%', 12)}${s('100%', 4)}</div></div>`)}</div>
      <div class="card matches">${[1, 2, 3, 4, 5].map(() => s('100%', 34, 'margin-bottom:10px'))}</div>
    </div>`;
}
