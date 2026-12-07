// Session Tracker: start / end / reset a stream session; live summary + history.
import { html, mount, icon, $, timeAgo } from '../core/dom.js';
import { account } from '../core/account.js';
import { sessions } from '../core/sessions.js';
import { describeError } from '../core/errors.js';
import { toast } from '../core/toast.js';
import { loadTiers } from '../core/tiers.js';
import { loadAgents, loadMaps, agentIcon, mapThumb } from '../core/assets.js';
import { createLiveFeed } from '../core/live.js';
import { signed } from '../shared/stats.js';

const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '—');
const kdText = (kd) => (kd && Number.isFinite(kd.value) ? kd.value.toFixed(2) : '—');
function duration(ms) {
  if (!Number.isFinite(ms)) return '—';
  const m = Math.floor(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

export async function render(page, { navigate }) {
  const acct = account.get();
  mount(page, html`
    <header class="page__head">
      <div>
        <span class="eyebrow">Stream</span>
        <h1>Session Tracker</h1>
        <p>Start a session when you go live. Completed competitive matches from that moment are added automatically, and your overlays show the session too.</p>
      </div>
    </header>
    <div data-active></div>
    <section class="sx-history" aria-labelledby="hist-title">
      <h2 class="sx-h2" id="hist-title">Past sessions</h2>
      <div data-history></div>
    </section>
  `);

  if (!acct) {
    mount($('[data-active]', page), html`
      <div class="empty-state card">
        <span class="empty-state__icon empty-state__icon--info">${icon('info')}</span>
        <h2>Connect your VALORANT account</h2>
        <p class="muted">Sessions track the account you connect in Settings.</p>
        <a class="btn btn--primary" href="/settings#account">Connect account ${icon('arrow')}</a>
      </div>`);
    $('.sx-history', page).hidden = true;
    return;
  }

  const [tiers, agents, maps] = await Promise.all([loadTiers(), loadAgents(), loadMaps()]);
  const activeRoot = $('[data-active]', page);
  const histRoot = $('[data-history]', page);
  let current = null;
  let busy = false;

  const rankBlock = (r, label) => {
    const t = r ? tiers?.get(r.tier) : null;
    return html`<div class="sx-rank">
      ${t?.largeIcon ? html`<img src="${t.largeIcon}" alt="" width="48" height="48">` : html`<span class="sx-rank__blank" aria-hidden="true"></span>`}
      <div><span class="eyebrow">${label}</span><div class="sx-rank__name">${r?.tierName ?? 'Unknown'}</div><div class="muted small">${Number.isFinite(r?.rr) ? `${r.rr} RR` : 'RR not available'}</div></div>
    </div>`;
  };

  const matchRows = (s) => html`
    <table class="mtable sx-matches">
      <thead><tr><th scope="col"><span class="sr-only">Result</span></th><th scope="col">Map · Agent</th><th scope="col">Score</th><th scope="col">K / D / A</th><th scope="col">RR</th><th scope="col" class="hide-sm">When</th></tr></thead>
      <tbody>
        ${s.matches.map((m) => {
          const href = /^[0-9a-f-]{36}$/i.test(m.matchId) ? `/match?id=${encodeURIComponent(m.matchId)}&region=${encodeURIComponent(acct.region)}` : null;
          const thumb = mapThumb(maps, m.mapId, m.map);
          const ai = agentIcon(agents, m.agentId, m.agent);
          return html`
            <tr class="m m--${m.result}" ${href ? html`data-href="${href}"` : ''}>
              <td><span class="m__res">${m.result === 'win' ? 'W' : m.result === 'loss' ? 'L' : 'D'}</span></td>
              <td><div class="m__where">${thumb ? html`<img class="m__thumb" src="${thumb}" alt="" width="64" height="32" loading="lazy">` : ''}<div>
                ${href ? html`<a class="m__link m__map" href="${href}">${m.map}</a>` : html`<div class="m__map">${m.map}</div>`}
                <div class="m__agent muted small">${ai ? html`<img src="${ai}" alt="" width="18" height="18" loading="lazy">` : ''}${m.agent}</div></div></div></td>
              <td class="num">${m.roundsWon}–${m.roundsLost}</td>
              <td class="num">${m.kills} / ${m.deaths} / ${m.assists}</td>
              <td class="num ${m.rrChange > 0 ? 'is-up' : m.rrChange < 0 ? 'is-down' : ''}">${Number.isFinite(m.rrChange) ? signed(m.rrChange) : '—'}</td>
              <td class="muted hide-sm">${timeAgo(m.startedAt)}</td>
            </tr>`;
        })}
      </tbody>
    </table>`;

  const statTiles = (s) => html`
    <div class="tiles sx-tiles">
      ${tile('Record', `${s.wins}W ${s.losses}L${s.draws ? ` ${s.draws}D` : ''}`, `${s.games} ${s.games === 1 ? 'match' : 'matches'}`)}
      ${tile('Win rate', pct(s.winRate), s.games ? `${s.wins} of ${s.games} won` : 'No matches yet')}
      ${tile('Net RR', Number.isFinite(s.netRR.value) ? signed(s.netRR.value) : '—', s.netRR.complete ? 'From each match\'s RR change' : 'Partial: some RR changes unknown', s.netRR.value > 0 ? 'is-up' : s.netRR.value < 0 ? 'is-down' : '')}
      ${tile('K/D', kdText(s.kd), `${s.kills} / ${s.deaths} / ${s.assists}${s.kd?.perfect ? ' · no deaths' : ''}`)}
      ${tile('Headshot %', pct(s.hs), 'Of all hits')}
      ${tile('Avg ACS', Number.isFinite(s.acs) ? Math.round(s.acs) : '—', 'Combat score per round')}
    </div>`;

  const highlights = (s) => html`
    <div class="sx-highlights">
      ${s.bestMatch ? html`<div class="sx-hl"><span class="eyebrow">Best match</span><div><strong>${s.bestMatch.agent}</strong> on ${s.bestMatch.map} · <span class="num">${Math.round(s.bestMatch.acs)}</span> ACS · <span class="num">${s.bestMatch.kills}/${s.bestMatch.deaths}/${s.bestMatch.assists}</span></div></div>` : ''}
      ${s.topAgent ? html`<div class="sx-hl"><span class="eyebrow">Most played</span><div class="sx-agent">${agentIcon(agents, null, s.topAgent.name) ? html`<img src="${agentIcon(agents, null, s.topAgent.name)}" alt="" width="24" height="24">` : ''}<strong>${s.topAgent.name}</strong> · ${s.topAgent.games} ${s.topAgent.games === 1 ? 'match' : 'matches'}</div></div>` : ''}
    </div>`;

  function drawActive(s, err = null) {
    current = s;
    if (err && !s) {
      const d = describeError(err.code);
      mount(activeRoot, html`<div class="empty-state card"><span class="empty-state__icon empty-state__icon--${d.tone}">${icon('alert')}</span><h2>${d.title}</h2><p class="muted">${d.message}</p></div>`);
      return;
    }
    if (!s) {
      mount(activeRoot, html`
        <div class="card card--tick sx-start">
          <div>
            <h2>No session running</h2>
            <p class="muted">Press Start when you go live. Wins, losses, RR and stats add up as you finish matches. Your dashboard and OBS overlays (Broadcast, Recap, Ledge, Strip) show it live.</p>
          </div>
          <button type="button" class="btn btn--primary btn--lg" data-start>Start session</button>
        </div>`);
      return;
    }
    mount(activeRoot, html`
      <section class="card card--tick sx-live" aria-label="Current session">
        <div class="sx-live__head">
          <div>
            <span class="badge badge--accent"><span class="dot dot--live"></span>Live session</span>
            <div class="muted small sx-when">Started ${new Date(s.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · <span data-duration>${duration(s.durationMs)}</span></div>
          </div>
          <div class="row">
            <button type="button" class="btn btn--ghost btn--danger" data-reset title="Discard this session and start a new one now">Reset</button>
            <button type="button" class="btn btn--primary" data-end>End session</button>
          </div>
        </div>
        <div class="sx-journey">
          ${rankBlock(s.start, 'Start')}
          <span class="sx-arrow" aria-hidden="true">→</span>
          ${rankBlock(s.now, 'Now')}
        </div>
        ${statTiles(s)}
        ${highlights(s)}
        <h3 class="sx-h3">Matches this session</h3>
        ${s.matches.length ? matchRows(s) : html`<p class="muted">No completed competitive matches yet. They appear here within a minute or two after each game.</p>`}
      </section>`);
  }

  async function drawHistory() {
    let list;
    try { list = await sessions.history(acct); } catch (err) {
      mount(histRoot, html`<p class="muted">${describeError(err.code).message}</p>`);
      return;
    }
    if (!list.length) {
      mount(histRoot, html`<p class="muted">Finished sessions appear here.</p>`);
      return;
    }
    mount(histRoot, html`${list.map((s) => html`
      <details class="card sx-past">
        <summary>
          <span class="sx-past__date"><strong>${new Date(s.startedAt).toLocaleDateString()}</strong> <span class="muted small">${new Date(s.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${duration(s.durationMs)}</span></span>
          <span class="num">${s.wins}W ${s.losses}L${s.draws ? ` ${s.draws}D` : ''}</span>
          <span class="num ${s.netRR.value > 0 ? 'is-up' : s.netRR.value < 0 ? 'is-down' : ''}">${Number.isFinite(s.netRR.value) ? `${signed(s.netRR.value)} RR` : 'RR —'}${s.netRR.complete ? '' : '*'}</span>
          <span class="num muted">K/D ${kdText(s.kd)}</span>
          <span class="num muted hide-sm">HS ${pct(s.hs)}</span>
        </summary>
        <div class="sx-past__body">
          <div class="sx-journey">${rankBlock(s.start, 'Start')}<span class="sx-arrow" aria-hidden="true">→</span>${rankBlock(s.now, 'End')}</div>
          ${statTiles(s)}
          ${highlights(s)}
          ${s.matches.length ? matchRows(s) : html`<p class="muted">No matches in this session.</p>`}
          <div><button type="button" class="btn btn--ghost btn--danger" data-delete="${s.id}">Delete this session</button></div>
        </div>
      </details>`)}`);
  }

  // Live refresh of the active session (pauses while the tab is hidden).
  const feed = createLiveFeed({
    load: () => sessions.active(acct).then((s) => ({ s, fetchedAt: new Date().toISOString(), stale: false })),
    intervalSec: 60,
    onData: (wrap) => { if (!busy) drawActive(wrap.s); },
    onError: (err) => drawActive(current, err),
  });
  const tick = setInterval(() => {
    const el = $('[data-duration]', page);
    if (el && current) el.textContent = duration(Date.now() - Date.parse(current.startedAt));
  }, 30000);

  page.addEventListener('click', async (e) => {
    const row = e.target.closest('tr[data-href]');
    if (row && !e.target.closest('a')) { navigate(row.dataset.href); return; }
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const run = async (fn, okTitle, okMsg) => {
      busy = true; b.disabled = true;
      try { const r = await fn(); toast.success(okTitle, okMsg); return r; } catch (err) { const d = describeError(err.code); toast.error(d.title, err.message || d.message); return undefined; } finally { busy = false; b.disabled = false; }
    };
    if (b.matches('[data-start]')) {
      const s = await run(() => sessions.start(acct), 'Session started', 'Good luck! Matches are added as you finish them.');
      if (s !== undefined) drawActive(s);
    } else if (b.matches('[data-end]')) {
      if (!confirm('End this session? It moves to your history.')) return;
      const s = await run(() => sessions.end(current.id), 'Session ended', 'Saved to your history.');
      if (s !== undefined) { drawActive(null); drawHistory(); }
    } else if (b.matches('[data-reset]')) {
      if (!confirm('Reset? This deletes the current session\'s results and starts a new session now.')) return;
      const s = await run(() => sessions.reset(acct), 'Session reset', 'A fresh session has started.');
      if (s !== undefined) drawActive(s);
    } else if (b.dataset.delete) {
      if (!confirm('Delete this past session permanently?')) return;
      const r = await run(() => sessions.remove(b.dataset.delete), 'Session deleted', '');
      if (r !== undefined) drawHistory();
    }
  });

  mount(activeRoot, html`<div class="skel" style="height:220px;border-radius:14px"></div>`);
  feed.start();
  drawHistory();
  return () => { feed.stop(); clearInterval(tick); };
}

function tile(label, value, sub, toneCls = '') {
  return html`<div class="card tile"><span class="tile__label">${label}</span><span class="tile__value num ${toneCls}">${value}</span><span class="tile__sub muted">${sub}</span></div>`;
}
