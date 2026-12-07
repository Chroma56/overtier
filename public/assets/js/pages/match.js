// Match details: /match?id=<match id>&region=<region>
import { html, mount, icon, $, $$ } from '../core/dom.js';
import { api } from '../core/api.js';
import { account } from '../core/account.js';
import { describeError } from '../core/errors.js';
import { loadTiers } from '../core/tiers.js';
import { loadAgents, loadMaps, agentIcon, mapThumb } from '../core/assets.js';
import { analyseMatch, BUY_LABEL } from '../shared/match-stats.js';
import { tierName } from '../shared/ranks.js';
import { signed } from '../shared/stats.js';

const TABS = [['scoreboard', 'Scoreboard'], ['performance', 'Performance'], ['economy', 'Economy'], ['rounds', 'Rounds'], ['duels', 'Duels']];
const HIDE_KEY = 'overtier.hideNames.v1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const f0 = (v) => (Number.isFinite(v) ? String(Math.round(v)) : '—');
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '—');
const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '—');
const tone = (v) => (v > 0 ? 'is-up' : v < 0 ? 'is-down' : '');
const mmss = (ms) => (Number.isFinite(ms) ? `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}` : '');

export async function render(page) {
  page.classList.add('page--wide');
  const params = new URLSearchParams(location.search);
  const id = params.get('id') ?? '';
  const acct = account.get();
  const region = (params.get('region') ?? acct?.region ?? '').toLowerCase();
  let tab = TABS.some(([t]) => t === location.hash.slice(1)) ? location.hash.slice(1) : 'scoreboard';
  let hideNames = localStorage.getItem(HIDE_KEY) === '1';

  mount(page, html`<a class="back-link" href="/dashboard">← Dashboard</a><div data-body>${skeleton()}</div>`);
  const body = $('[data-body]', page);

  if (!UUID.test(id) || !region) {
    return drawError('bad_input', 'This match link is incomplete. Open a match from your dashboard.');
  }

  let m, a, tiers, agents, maps;
  try {
    [m, tiers, agents, maps] = await Promise.all([
      api.get(`/api/match?region=${encodeURIComponent(region)}&id=${encodeURIComponent(id)}`, { timeoutMs: 20000 }),
      loadTiers(), loadAgents(), loadMaps(),
    ]);
    a = analyseMatch(m, acct?.puuid ?? null);
  } catch (err) {
    return drawError(err.code ?? 'unknown');
  }
  document.title = `${m.map.name} · Match · Overtier`;

  // ── helpers bound to this match ─────────────────────────────────────────
  // "Your team" only makes sense when the connected player was in this match.
  const [MINE, ENEMY] = a.me ? ['Your team', 'Enemy team'] : ['Team A', 'Team B'];
  const byId = new Map(a.mine.players.concat(a.enemy.players).map((p) => [p.puuid, p]));
  const isAlly = (p) => p.team === a.myTeam;
  const nameOf = (p) => (hideNames && !p.isMe ? `${p.agent.name} (${isAlly(p) ? 'ally' : 'enemy'})` : p.name);
  const tagOf = (p) => (hideNames && !p.isMe ? '' : `#${p.tag}`);
  const agentImg = (p, size = 32) => {
    const src = agentIcon(agents, p.agent.id, p.agent.name);
    return src ? html`<img class="mx-agent" src="${src}" alt="" width="${size}" height="${size}" loading="lazy">` : html`<span class="mx-agent mx-agent--txt" aria-hidden="true">${p.agent.name.slice(0, 2)}</span>`;
  };
  const rankImg = (tier, size = 22) => {
    const t = tiers?.get(tier);
    return t?.smallIcon ? html`<img class="mx-rank" src="${t.smallIcon}" alt="" width="${size}" height="${size}" loading="lazy">` : '';
  };
  const who = (puuid) => {
    const p = byId.get(puuid);
    return p ? html`<span class="mx-who ${isAlly(p) ? 'is-ally' : 'is-enemy'}">${agentImg(p, 20)}${nameOf(p)}</span>` : html`<span class="mx-who">Unknown</span>`;
  };

  const won = a.mine.won;
  const draw = !a.mine.won && !a.enemy.won;
  const thumb = mapThumb(maps, m.map.id, m.map.name);

  function drawPage() {
    mount(body, html`
      <header class="mx-head ${won ? 'is-win' : draw ? 'is-draw' : 'is-loss'}">
        ${thumb ? html`<img class="mx-head__bg" src="${thumb}" alt="" aria-hidden="true">` : ''}
        <div class="mx-head__main">
          <span class="eyebrow">${m.queueName ?? 'Competitive'} · ${m.season ? m.season.toUpperCase() : ''}</span>
          <h1>${m.map.name}</h1>
          <div class="muted small">${m.startedAt ? new Date(m.startedAt).toLocaleString() : ''}${m.lengthMs ? ` · ${mmss(m.lengthMs)}` : ''}</div>
        </div>
        <div class="mx-score" aria-label="Final score">
          <span class="mx-score__team">${MINE}</span>
          <b class="mx-score__n ${won ? 'is-up' : ''}">${a.mine.score}</b>
          <span class="mx-score__sep">:</span>
          <b class="mx-score__n ${a.enemy.won ? 'is-down' : ''}">${a.enemy.score}</b>
          <span class="mx-score__team">${ENEMY}</span>
          <span class="mx-result">${won ? 'Victory' : draw ? 'Draw' : 'Defeat'}</span>
        </div>
        <label class="mx-hide"><input type="checkbox" data-hide ${hideNames ? html`checked` : ''}> Hide other players' names</label>
      </header>

      ${roundStrip()}

      <div class="mx-tabs" role="tablist" aria-label="Match details">
        ${TABS.map(([t, label]) => html`<button type="button" role="tab" id="tab-${t}" aria-controls="panel" aria-selected="${String(t === tab)}" tabindex="${t === tab ? '0' : '-1'}" data-tab="${t}">${label}</button>`)}
      </div>
      <section id="panel" role="tabpanel" aria-labelledby="tab-${tab}" class="mx-panel">${panel()}</section>
    `);
  }

  function panel() {
    switch (tab) {
      case 'performance': return performance();
      case 'economy': return economy();
      case 'rounds': return roundsTab();
      case 'duels': return duelsTab();
      default: return scoreboard();
    }
  }

  // ── Round strip (top) ───────────────────────────────────────────────────
  function roundStrip() {
    return html`
      <div class="mx-strip" role="img" aria-label="Rounds won: your team ${a.mine.score}, enemy ${a.enemy.score}">
        <div class="mx-strip__labels"><span class="is-up">You ${a.mine.score}</span><span class="is-down">Enemy ${a.enemy.score}</span></div>
        <div class="mx-strip__rounds">
          ${a.rounds.map((r) => html`
            <div class="mx-strip__r ${r.n === 13 || r.n === 25 ? 'is-half' : ''}" title="Round ${r.n}: ${r.iWon ? 'won' : 'lost'} · ${r.end.label}">
              <span class="mx-strip__cell">${r.iWon ? endIcon(r.end.key, 'up') : ''}</span>
              <span class="mx-strip__cell">${r.iWon ? '' : endIcon(r.end.key, 'down')}</span>
              <span class="mx-strip__n">${r.n}</span>
            </div>`)}
        </div>
      </div>`;
  }

  // ── Scoreboard ──────────────────────────────────────────────────────────
  function teamTable(t, label) {
    return html`
      <div class="mx-team card ${t.id === a.myTeam ? 'is-mine' : 'is-enemy'}">
        <div class="mx-team__head"><h2>${label}</h2><b class="mx-team__score ${t.won ? 'is-up' : 'is-down'}">${t.score}</b></div>
        <div class="mx-scroll">
          <table class="mx-table">
            <thead><tr>
              <th scope="col" class="mx-col-player">Player</th><th scope="col">Rank</th><th scope="col" title="Average combat score">ACS</th>
              <th scope="col">K</th><th scope="col">D</th><th scope="col">A</th><th scope="col">+/−</th><th scope="col">K/D</th>
              <th scope="col" title="Average damage per round">ADR</th><th scope="col">HS%</th><th scope="col" title="Kill, assist, survive or traded">KAST</th>
              <th scope="col" title="First kills">FK</th><th scope="col" title="First deaths">FD</th><th scope="col" title="Rounds with 3+ kills">MK</th>
            </tr></thead>
            <tbody>
              ${t.players.map((p) => html`
                <tr class="${p.isMe ? 'is-me' : ''}">
                  <td class="mx-col-player">
                    <div class="mx-player">${agentImg(p)}<div>
                      <div class="mx-player__name">${nameOf(p)} ${p.isMe ? html`<span class="mx-you">You</span>` : ''}${p.puuid === a.mvp ? html` <span class="mx-mvp" title="Highest ACS in the match">★ MVP</span>` : ''}</div>
                      <div class="muted small">${p.agent.name}${tagOf(p) ? html` · <span class="mx-tag">${tagOf(p)}</span>` : ''}</div>
                    </div></div>
                  </td>
                  <td><span class="mx-rankcell">${rankImg(p.tier.id)}<span class="small">${p.tier.name ?? tierName(p.tier.id)}</span></span></td>
                  <td class="num mx-strong">${f0(p.acs)}</td>
                  <td class="num">${p.stats.kills}</td><td class="num">${p.stats.deaths}</td><td class="num">${p.stats.assists}</td>
                  <td class="num ${tone(p.plusMinus)}">${signed(p.plusMinus)}</td>
                  <td class="num ${p.kd >= 1 ? 'is-up' : 'is-down'}">${f2(p.kd)}</td>
                  <td class="num">${f0(p.adr)}</td><td class="num">${pct(p.hs)}</td><td class="num">${pct(p.kast)}</td>
                  <td class="num">${p.fk}</td><td class="num">${p.fd}</td><td class="num">${p.mk}</td>
                </tr>`)}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function scoreboard() {
    return html`
      <div class="mx-board">
        <div class="mx-board__main">
          ${teamTable(a.mine, MINE)}
          ${teamTable(a.enemy, ENEMY)}
        </div>
        <aside class="mx-board__side">
          <div class="card mx-side">
            <h2 class="card__title">How it went</h2>
            ${momentumChart()}
            <p class="small">${storyLine()}</p>
            <div class="mx-sides">
              <div><span class="muted small">Attack</span> <b>${a.sides.attack[0]}/${a.sides.attack[1]}</b></div>
              <div><span class="muted small">Defence</span> <b>${a.sides.defence[0]}/${a.sides.defence[1]}</b></div>
            </div>
          </div>
          <div class="card mx-side">
            <h2 class="card__title">Teams</h2>
            ${[a.mine, a.enemy].map((t) => html`
              <div class="mx-ranks">
                <span class="small ${t.id === a.myTeam ? 'is-up' : 'is-down'}">${t.id === a.myTeam ? MINE : ENEMY}</span>
                <span class="mx-ranks__icons">${t.players.map((p) => rankImg(p.tier.id, 26))}</span>
              </div>`)}
            <div class="mx-compare">
              ${[
                ['Kills', a.mine.kills, a.enemy.kills, f0],
                ['First kills', a.mine.firstKills, a.enemy.firstKills, f0],
                ['Trades', a.mine.trades, a.enemy.trades, f0],
                ['Clutches', a.mine.clutches, a.enemy.clutches, f0],
                ['ADR', a.mine.adr, a.enemy.adr, f0],
                ['Average ACS', a.mine.acs, a.enemy.acs, f0],
                ['Plants', a.mine.plants, a.enemy.plants, f0],
                ['Defuses', a.mine.defuses, a.enemy.defuses, f0],
              ].map(([label, x, y, fmt]) => compareBar(label, x, y, fmt))}
            </div>
          </div>
        </aside>
      </div>`;
  }

  function compareBar(label, x, y, fmt) {
    const total = x + y || 1;
    return html`
      <div class="mx-cmp">
        <div class="mx-cmp__vals"><b>${fmt(x)}</b><span class="muted small">${label}</span><b>${fmt(y)}</b></div>
        <div class="mx-cmp__bar" aria-hidden="true"><i class="is-mine" style="flex:${x / total}"></i><i class="is-enemy" style="flex:${y / total}"></i></div>
      </div>`;
  }

  function storyLine() {
    const [h1w, h1l] = a.halves.first;
    let best = 0, cur = 0, bestStart = 0, start = 0;
    a.rounds.forEach((r) => { if (r.iWon) { if (cur === 0) start = r.n; cur++; if (cur > best) { best = cur; bestStart = start; } } else cur = 0; });
    const parts = [`Your team was ${h1w}–${h1l} at half-time.`];
    if (best >= 3) parts.push(`Best run: ${best} rounds in a row from round ${bestStart}.`);
    if (a.halves.ot[0] + a.halves.ot[1] > 0) parts.push(`Went to overtime (${a.halves.ot[0]}–${a.halves.ot[1]}).`);
    return parts.join(' ');
  }

  // Single-series line: round difference after each round (above 0 = your team ahead).
  function momentumChart() {
    const W = 300, H = 110, P = 8;
    const vals = [0, ...a.rounds.map((r) => r.score[0] - r.score[1])];
    const max = Math.max(3, ...vals.map(Math.abs));
    const x = (i) => P + (i / Math.max(1, vals.length - 1)) * (W - 2 * P);
    const y = (v) => H / 2 - (v / max) * (H / 2 - P);
    const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const halfX = vals.length > 13 ? x(12) : null;
    return html`
      <svg class="mx-momentum" viewBox="0 0 ${W} ${H}" role="img" aria-label="Round difference over the match, ending ${signed(vals.at(-1))}">
        <line class="mx-momentum__zero" x1="${P}" x2="${W - P}" y1="${H / 2}" y2="${H / 2}"/>
        ${halfX ? html`<line class="mx-momentum__half" x1="${halfX}" x2="${halfX}" y1="${P}" y2="${H - P}"/>` : ''}
        <path class="mx-momentum__line" d="${d}"/>
        <text class="mx-momentum__lbl" x="${P}" y="${P + 8}">Ahead</text>
        <text class="mx-momentum__lbl" x="${P}" y="${H - 2}">Behind</text>
      </svg>`;
  }

  // ── Performance ─────────────────────────────────────────────────────────
  function performance() {
    const all = [...a.mine.players, ...a.enemy.players];
    const meP = all.find((p) => p.isMe);
    const lobby = (f) => all.reduce((s, p) => s + f(p), 0) / (all.length || 1);
    const highlight = meP ? html`
      <div class="mx-me card card--tick">
        ${agentImg(meP, 56)}
        <div class="mx-me__stats">
          ${[
            ['ACS', f0(meP.acs), meP.acs - lobby((p) => p.acs)],
            ['ADR', f0(meP.adr), meP.adr - lobby((p) => p.adr)],
            ['KAST', pct(meP.kast), meP.kast - lobby((p) => p.kast)],
            ['K/D', f2(meP.kd), meP.kd - lobby((p) => p.kd)],
            ['HS%', pct(meP.hs), (meP.hs ?? 0) - lobby((p) => p.hs ?? 0)],
          ].map(([l, v, diff]) => html`
            <div><span class="ov-lbl muted small">${l}</span><b class="num">${v}</b><span class="small ${tone(diff)}">${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(l === 'K/D' ? 2 : 0)} vs lobby</span></div>`)}
        </div>
      </div>` : '';
    const row = (p) => html`
      <tr class="${p.isMe ? 'is-me' : ''}">
        <td class="mx-col-player"><div class="mx-player">${agentImg(p, 26)}<span class="mx-player__name">${nameOf(p)}</span></div></td>
        <td class="num mx-strong">${f0(p.acs)}</td>
        <td class="num ${tone(p.ddDelta)}" title="Damage dealt minus received, per round">${signed(Math.round(p.ddDelta))}</td>
        <td class="num">${f0(p.adr)}</td><td class="num">${pct(p.kast)}</td>
        <td class="num">${p.trades}</td><td class="num">${p.fk}</td><td class="num">${p.fd}</td>
        <td class="num">${p.multi[2]}</td><td class="num">${p.multi[3]}</td><td class="num">${p.multi[4]}</td><td class="num">${p.multi[5]}</td>
        <td class="small">${p.clutches.length ? p.clutches.map((c) => `1v${c.vs}`).join(', ') : '—'}</td>
        <td class="num">${p.plants}</td><td class="num">${p.defuses}</td>
        <td class="num small muted">${[p.abilities.c, p.abilities.q, p.abilities.e, p.abilities.x].map((v) => v ?? '–').join(' / ')}</td>
      </tr>`;
    return html`
      ${highlight}
      <div class="card mx-scroll">
        <table class="mx-table">
          <thead><tr>
            <th scope="col" class="mx-col-player">Player</th><th scope="col">ACS</th><th scope="col" title="Damage delta per round">DDΔ</th>
            <th scope="col">ADR</th><th scope="col">KAST</th><th scope="col" title="Kills that avenged a teammate within 5 s">Trades</th>
            <th scope="col">FK</th><th scope="col">FD</th><th scope="col">2K</th><th scope="col">3K</th><th scope="col">4K</th><th scope="col">5K</th>
            <th scope="col">Clutches won</th><th scope="col">Plants</th><th scope="col">Defuses</th><th scope="col" title="Ability uses: C / Q / E / X">Abilities</th>
          </tr></thead>
          <tbody>
            <tr class="mx-sep"><th colspan="16" scope="rowgroup" class="is-up">${MINE}</th></tr>
            ${a.mine.players.map(row)}
            <tr class="mx-sep"><th colspan="16" scope="rowgroup" class="is-down">${ENEMY}</th></tr>
            ${a.enemy.players.map(row)}
          </tbody>
        </table>
      </div>`;
  }

  // ── Economy ─────────────────────────────────────────────────────────────
  function economy() {
    const buys = ['pistol', 'eco', 'half', 'full'];
    const all = [...a.mine.players, ...a.enemy.players];
    return html`
      <div class="mx-econ-summary">
        ${buys.map((b) => {
          const rec = a.buyRecord[b];
          return html`<div class="card tile"><span class="tile__label">${BUY_LABEL[b]} rounds</span>
            <span class="tile__value num">${rec ? `${rec[0]}/${rec[1]}` : '—'}</span>
            <span class="tile__sub muted">${rec ? `${Math.round((rec[0] / rec[1]) * 100)}% won by your team` : 'None this match'}</span></div>`;
        })}
      </div>
      <div class="card mx-scroll">
        <table class="mx-table mx-econ">
          <thead><tr><th scope="col" class="mx-col-player">Round</th>${a.rounds.map((r) => html`<th scope="col" class="${r.n === 13 ? 'is-half' : ''}">${r.n}</th>`)}</tr></thead>
          <tbody>
            ${[[a.myTeam, MINE], [a.enemyTeam, ENEMY]].map(([team, label]) => html`
              <tr>
                <th scope="row" class="mx-col-player">${label}</th>
                ${a.rounds.map((r) => {
                  const e = r.econ[team];
                  const winner = r.winner === team;
                  return html`<td class="mx-econ__cell ${winner ? 'is-winner' : ''} ${r.n === 13 ? 'is-half' : ''}" title="${e?.buy ? BUY_LABEL[e.buy] : 'Unknown'} · average loadout ${f0(e?.avgLoadout)} credits${winner ? ' · won the round' : ''}">
                    <span class="mx-buy mx-buy--${e?.buy ?? 'none'}">${e?.buy ? BUY_LABEL[e.buy].split(' ')[0] : '—'}</span>
                    <span class="small muted num">${Number.isFinite(e?.avgLoadout) ? `${(e.avgLoadout / 1000).toFixed(1)}k` : ''}</span>
                  </td>`;
                })}
              </tr>`)}
          </tbody>
        </table>
      </div>
      <p class="muted small">Buy types are estimated from each team's average loadout value: Eco under 1,500, Half buy under 3,700, Full buy 3,700+; rounds 1 and 13 are pistol rounds. Highlighted cells won the round.</p>
      <div class="card mx-scroll">
        <table class="mx-table">
          <thead><tr><th scope="col" class="mx-col-player">Player</th><th scope="col">Avg loadout</th><th scope="col">Avg spent</th><th scope="col">Total spent</th></tr></thead>
          <tbody>${all.map((p) => html`
            <tr class="${p.isMe ? 'is-me' : ''}"><td class="mx-col-player"><div class="mx-player">${agentImg(p, 24)}<span class="mx-player__name ${isAlly(p) ? '' : 'is-down'}">${nameOf(p)}</span></div></td>
            <td class="num">${f0(p.economy.loadoutAvg)}</td><td class="num">${f0(p.economy.spentAvg)}</td><td class="num">${f0(p.economy.spent)}</td></tr>`)}
          </tbody>
        </table>
      </div>`;
  }

  // ── Rounds ──────────────────────────────────────────────────────────────
  function roundsTab() {
    return html`
      <div class="mx-rounds">
        ${a.rounds.map((r) => html`
          <details class="mx-round card ${r.iWon ? 'is-win' : 'is-loss'}">
            <summary>
              <span class="mx-round__n">R${r.n}</span>
              <span class="mx-round__res ${r.iWon ? 'is-up' : 'is-down'}">${r.iWon ? 'Won' : 'Lost'}</span>
              <span class="mx-round__end">${endIcon(r.end.key, r.iWon ? 'up' : 'down')} ${r.end.label}</span>
              ${r.mySide ? html`<span class="badge">${r.mySide === 'attack' ? 'Attack' : 'Defence'}</span>` : ''}
              ${r.clutch ? html`<span class="badge badge--accent">Clutch 1v${r.clutch.vs}</span>` : ''}
              <span class="mx-round__score num">${r.score[0]}–${r.score[1]}</span>
            </summary>
            <div class="mx-round__body">
              <div class="mx-round__facts small">
                ${r.firstBlood ? html`<span>First blood: ${who(r.firstBlood.killer)} → ${who(r.firstBlood.victim)}</span>` : ''}
                ${r.plant ? html`<span>Spike planted${r.plant.site ? ` on ${r.plant.site}` : ''} by ${who(r.plant.by)} at ${mmss(r.plant.timeMs)}</span>` : ''}
                ${r.defuse ? html`<span>Defused by ${who(r.defuse.by)} at ${mmss(r.defuse.timeMs)}</span>` : ''}
                <span>Buys: you ${BUY_LABEL[r.econ[a.myTeam]?.buy] ?? '—'} · enemy ${BUY_LABEL[r.econ[a.enemyTeam]?.buy] ?? '—'}</span>
              </div>
              <ol class="mx-feed">
                ${r.kills.map((k) => html`
                  <li><span class="muted small num">${mmss(k.timeMs)}</span> ${who(k.killer)} <span class="mx-weapon">${k.weapon ?? 'killed'}</span> ${who(k.victim)}</li>`)}
                ${r.kills.length ? '' : html`<li class="muted small">No kills recorded.</li>`}
              </ol>
            </div>
          </details>`)}
      </div>`;
  }

  // ── Duels ───────────────────────────────────────────────────────────────
  function duelsTab() {
    const mine = a.mine.players, enemy = a.enemy.players;
    const meP = mine.find((p) => p.isMe);
    return html`
      ${meP ? html`
        <div class="card mx-myduels">
          <h2 class="card__title">Your duels</h2>
          <div class="mx-myduels__list">
            ${enemy.map((e) => {
              const k = a.duel(meP.puuid, e.puuid), d = a.duel(e.puuid, meP.puuid);
              const t = k + d || 1;
              return html`<div class="mx-duel">
                ${agentImg(e, 28)}<span class="mx-duel__name">${nameOf(e)}</span>
                <div class="mx-duel__bar" aria-hidden="true"><i class="is-mine" style="flex:${k / t}"></i><i class="is-enemy" style="flex:${d / t}"></i></div>
                <span class="num"><b class="is-up">${k}</b> – <b class="is-down">${d}</b></span>
              </div>`;
            })}
          </div>
        </div>` : ''}
      <div class="card mx-scroll">
        <table class="mx-table mx-matrix">
          <caption class="muted small">Each cell: kills by your player on that enemy – kills by that enemy on your player.</caption>
          <thead><tr><th scope="col" class="mx-col-player">Your team ↓ · Enemy →</th>${enemy.map((e) => html`<th scope="col" title="${nameOf(e)}">${agentImg(e, 28)}<span class="mx-matrix__nm">${nameOf(e)}</span></th>`)}</tr></thead>
          <tbody>
            ${mine.map((p) => html`
              <tr class="${p.isMe ? 'is-me' : ''}">
                <th scope="row" class="mx-col-player"><div class="mx-player">${agentImg(p, 26)}<span class="mx-player__name">${nameOf(p)}</span></div></th>
                ${enemy.map((e) => {
                  const k = a.duel(p.puuid, e.puuid), d = a.duel(e.puuid, p.puuid);
                  return html`<td class="mx-matrix__cell ${k > d ? 'is-ahead' : k < d ? 'is-behind' : ''}"><span class="num">${k}–${d}</span></td>`;
                })}
              </tr>`)}
          </tbody>
        </table>
      </div>`;
  }

  // ── events ──────────────────────────────────────────────────────────────
  page.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    tab = t.dataset.tab;
    history.replaceState({}, '', `${location.pathname}${location.search}#${tab}`);
    drawPage();
    $(`#tab-${tab}`, page)?.focus();
  });
  page.addEventListener('keydown', (e) => {
    if (!e.target.matches('[role="tab"]') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = TABS.findIndex(([t]) => t === tab);
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0];
    $(`#tab-${next}`, page)?.click();
  });
  page.addEventListener('change', (e) => {
    if (!e.target.matches('[data-hide]')) return;
    hideNames = e.target.checked;
    localStorage.setItem(HIDE_KEY, hideNames ? '1' : '0');
    drawPage();
  });

  drawPage();

  function drawError(code, message) {
    const d = describeError(code);
    mount(body, html`
      <div class="empty-state card">
        <span class="empty-state__icon empty-state__icon--${d.tone}">${icon('alert')}</span>
        <h2>${code === 'not_found' ? "We couldn't find that match" : d.title}</h2>
        <p class="muted">${message ?? (code === 'not_found' ? 'It may be too old, or from a different region.' : d.message)}</p>
        <a class="btn" href="/dashboard">Back to dashboard</a>
      </div>`);
  }
}

// Small original glyphs for how a round ended.
function endIcon(key, toneName) {
  const cls = `mx-end mx-end--${toneName}`;
  switch (key) {
    case 'boom': return html`<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1 10 6l5 .5-4 3.5 1.3 5L8 12.3 3.7 15 5 10 1 6.5 6 6z"/></svg>`;
    case 'defuse': return html`<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1 14 4v4c0 3.5-2.6 6-6 7-3.4-1-6-3.5-6-7V4z"/></svg>`;
    case 'time': return html`<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 4v4.5l3 2" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
    default: return html`<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
  }
}

function skeleton() {
  return html`<div aria-busy="true">
    <div class="skel" style="height:120px;border-radius:14px"></div>
    <div class="skel" style="height:56px;margin-top:16px"></div>
    <div class="skel" style="height:420px;margin-top:16px;border-radius:14px"></div></div>`;
}
