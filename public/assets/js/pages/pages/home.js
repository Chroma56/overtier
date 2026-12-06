import { html, mount, icon, $ } from '../core/dom.js';
import { tweenNumber, pulseClass } from '../core/motion.js';
import { loadTiers } from '../core/tiers.js';
import { prefersReducedMotion } from '../core/prefs.js';

// ── DEMO DATA ──────────────────────────────────────────────────────────────
// Everything below is a scripted demonstration for the landing page. It is NOT a
// real player and is always shown with a "Demo data" label.
const DEMO_START = { tier: 19, tierName: 'Diamond 2', rr: 64, wins: 4, losses: 2, net: 38, kd: 1.21, hs: 27 };
const DEMO_EVENTS = [
  { result: 'win', rr: +22, kd: 1.26, hs: 28 },
  { result: 'loss', rr: -16, kd: 1.18, hs: 27 },
  { result: 'win', rr: +24, kd: 1.22, hs: 29 },
  { result: 'win', rr: +21, kd: 1.27, hs: 29, promoteTo: { tier: 20, tierName: 'Diamond 3' } },
  { result: 'loss', rr: -14, kd: 1.24, hs: 28 },
];

const FEATURES = [
  { icon: 'layers', title: 'HUD Studio', text: 'Drag, style and snap every element of your overlay. Undo, presets and live preview included. No code.' },
  { icon: 'gauge', title: 'Live rank & RR', text: 'Rank, RR, peak and recent matches pulled from verified match data, refreshed automatically.' },
  { icon: 'timer', title: 'Session tracking', text: 'Start a session when you go live. Wins, losses, net RR, K/D and HS% add up match by match.' },
  { icon: 'chat', title: 'Chat commands', text: 'Ready-made !rank, !rr, !wl and !session commands for Nightbot, StreamElements and Streamer.bot.' },
  { icon: 'pulse', title: 'Built for OBS', text: 'One link per overlay. Transparent, flicker-free, keeps working when this site is closed.' },
  { icon: 'check', title: 'Private by default', text: 'API keys stay on our server, never in your overlay link. Revoke links or delete your data any time.' },
];

const SOFTWARE = ['OBS Studio', 'Streamlabs Desktop', 'Twitch', 'Nightbot', 'StreamElements', 'Streamer.bot'];

export async function render(page) {
  mount(page, html`
    <section class="hero">
      <div class="hero__copy">
        <span class="badge badge--accent"><span class="dot"></span>Free while in beta</span>
        <h1>Your rank, live on stream.<br><span class="hero__accent">Styled your way.</span></h1>
        <p class="hero__lede">Overtier turns your VALORANT competitive stats into overlays you design yourself, then keeps them updated in OBS while you play.</p>
        <div class="row hero__cta">
          <a class="btn btn--primary btn--lg" href="/studio">Open HUD Studio ${icon('arrow')}</a>
          <a class="btn btn--lg" href="#overlays">See overlay styles</a>
        </div>
        <ul class="hero__works" aria-label="Works with">
          ${SOFTWARE.slice(0, 3).map((s) => html`<li>${s}</li>`)}
        </ul>
      </div>

      <figure class="stage" aria-label="Animated overlay demonstration using demo data">
        <div class="stage__bar">
          <span class="stage__dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="num">Browser source · 1920×1080</span>
          <span class="badge badge--demo">Demo data</span>
        </div>
        <div class="stage__screen">
          <div class="hud" data-hud>
            <div class="hud__emblem" data-emblem>
              <svg class="hud__emblem-fallback" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 35 11.5v17L20 37 5 28.5v-17z" fill="none" stroke="currentColor" stroke-width="2"/></svg>
            </div>
            <div class="hud__main">
              <div class="hud__top">
                <span class="hud__tier" data-tier>${DEMO_START.tierName}</span>
                <span class="hud__rr num"><span data-rr>${DEMO_START.rr}</span><small>RR</small></span>
              </div>
              <div class="hud__bar" role="progressbar" aria-label="Rank rating" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${DEMO_START.rr}" data-bar-wrap>
                <i data-bar></i>
              </div>
              <dl class="hud__stats">
                <div><dt>Session</dt><dd class="num"><span data-wins>${DEMO_START.wins}</span>W <span data-losses>${DEMO_START.losses}</span>L</dd></div>
                <div><dt>Net RR</dt><dd class="num" data-net>+${DEMO_START.net}</dd></div>
                <div><dt>K/D</dt><dd class="num" data-kd>${DEMO_START.kd.toFixed(2)}</dd></div>
                <div><dt>HS</dt><dd class="num"><span data-hs>${DEMO_START.hs}</span>%</dd></div>
              </dl>
            </div>
            <div class="hud__event" data-event aria-live="off"></div>
          </div>
        </div>
        <figcaption class="stage__caption muted">Simulated matches play on a loop. Real overlays update only when a new verified match arrives.</figcaption>
      </figure>
    </section>

    <section class="section" id="how" aria-labelledby="how-title">
      <div class="section__head">
        <span class="eyebrow">How it works</span>
        <h2 id="how-title">From Riot ID to on-stream in three steps</h2>
      </div>
      <ol class="steps">
        <li class="card step">
          <span class="step__num num">01</span>
          <h3>Connect</h3>
          <p class="muted">Enter your Riot ID and region. No Riot password, ever. You choose what's shown.</p>
          <a class="step__link" href="/dashboard">See the dashboard demo ${icon('arrow')}</a>
        </li>
        <li class="card step">
          <span class="step__num num">02</span>
          <h3>Design</h3>
          <p class="muted">Start from a template in HUD Studio, then change colours, layout and which stats appear.</p>
          <a class="step__link" href="/studio">Open HUD Studio ${icon('arrow')}</a>
        </li>
        <li class="card step">
          <span class="step__num num">03</span>
          <h3>Go live</h3>
          <p class="muted">Paste your private overlay link into an OBS browser source. It updates by itself after each match.</p>
          <a class="step__link" href="/help#obs">OBS setup guide ${icon('arrow')}</a>
        </li>
      </ol>
    </section>

    <section class="section" id="features" aria-labelledby="features-title">
      <div class="section__head">
        <span class="eyebrow">Toolkit</span>
        <h2 id="features-title">Everything between your match and your viewers</h2>
      </div>
      <div class="features">
        ${FEATURES.map((f) => html`
          <article class="card feature">
            <span class="feature__icon">${icon(f.icon)}</span>
            <h3>${f.title}</h3>
            <p class="muted">${f.text}</p>
          </article>`)}
      </div>
    </section>

    <section class="section" id="overlays" aria-labelledby="overlays-title">
      <div class="section__head">
        <span class="eyebrow">Overlay styles</span>
        <h2 id="overlays-title">Ten original templates, each fully editable</h2>
        <p class="muted">A preview of four. All of them can be restyled in HUD Studio. <span class="badge badge--demo">Demo data</span></p>
      </div>
      <div class="previews">
        <figure class="preview">
          <div class="pv pv--strip"><b>D2</b><span class="num">64 RR</span><span class="num">4W 2L</span><span class="num pv__up">+38</span><span class="num">1.21 K/D</span></div>
          <figcaption>Competitive stats bar</figcaption>
        </figure>
        <figure class="preview">
          <div class="pv pv--ring"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26"/><circle cx="32" cy="32" r="26" pathLength="100" stroke-dasharray="64 100"/></svg><span class="num">64</span></div>
          <figcaption>Circular RR ring</figcaption>
        </figure>
        <figure class="preview">
          <div class="pv pv--timeline">${['w', 'w', 'l', 'w', 'l', 'w'].map((r) => html`<i class="pv__${r}" title="${r === 'w' ? 'Win' : 'Loss'}"></i>`)}</div>
          <figcaption>Recent match timeline</figcaption>
        </figure>
        <figure class="preview">
          <div class="pv pv--footer"><span>DIAMOND 2</span><span class="num">HS 27%</span><span class="num">K/D 1.21</span></div>
          <figcaption>Webcam footer</figcaption>
        </figure>
      </div>
    </section>

    <section class="section" aria-labelledby="works-title">
      <div class="section__head">
        <span class="eyebrow">Compatibility</span>
        <h2 id="works-title">Works with the tools you already stream with</h2>
      </div>
      <ul class="software">${SOFTWARE.map((s) => html`<li class="card">${s}</li>`)}</ul>
    </section>

    <section class="cta card card--tick">
      <div>
        <h2>Build your first overlay in a couple of minutes</h2>
        <p class="muted">Pick a template, connect your Riot ID, paste one link into OBS.</p>
      </div>
      <a class="btn btn--primary btn--lg" href="/studio">Open HUD Studio ${icon('arrow')}</a>
    </section>
  `);

  return startDemo(page);
}

/** Plays DEMO_EVENTS on a loop. Returns a cleanup function for the router. */
function startDemo(page) {
  const el = {
    hud: $('[data-hud]', page), emblem: $('[data-emblem]', page), tier: $('[data-tier]', page),
    rr: $('[data-rr]', page), bar: $('[data-bar]', page), barWrap: $('[data-bar-wrap]', page),
    wins: $('[data-wins]', page), losses: $('[data-losses]', page), net: $('[data-net]', page),
    kd: $('[data-kd]', page), hs: $('[data-hs]', page), event: $('[data-event]', page),
  };
  let state = { ...DEMO_START };
  let i = 0;
  let tiers = null;
  let stopped = false;
  const cancels = [];

  const setBar = (rr) => {
    el.bar.style.transform = `scaleX(${Math.max(0, Math.min(100, rr)) / 100})`;
    el.barWrap.setAttribute('aria-valuenow', String(rr));
  };
  const setEmblem = (tier) => {
    const t = tiers?.get(tier);
    if (!t?.largeIcon) return;
    let img = el.emblem.querySelector('img');
    if (!img) {
      img = new Image();
      img.alt = '';
      img.decoding = 'async';
      el.emblem.replaceChildren(img);
    }
    img.src = t.largeIcon;
  };

  setBar(state.rr);
  loadTiers().then((map) => { tiers = map; if (!stopped) setEmblem(state.tier); });

  const step = () => {
    if (stopped) return;
    cancels.splice(0).forEach((c) => c()); // previous step's animations have finished
    if (i === DEMO_EVENTS.length) {
      // Loop back silently to the starting state.
      i = 0;
      state = { ...DEMO_START };
      el.tier.textContent = state.tierName;
      el.rr.textContent = String(state.rr);
      el.wins.textContent = String(state.wins);
      el.losses.textContent = String(state.losses);
      el.net.textContent = `+${state.net}`;
      el.kd.textContent = state.kd.toFixed(2);
      el.hs.textContent = String(state.hs);
      setBar(state.rr);
      setEmblem(state.tier);
      return;
    }
    const ev = DEMO_EVENTS[i++];
    const prev = state;
    const next = { ...prev, kd: ev.kd, hs: ev.hs, net: prev.net + ev.rr };
    next.wins = prev.wins + (ev.result === 'win' ? 1 : 0);
    next.losses = prev.losses + (ev.result === 'loss' ? 1 : 0);
    next.rr = prev.rr + ev.rr;
    if (ev.promoteTo) {
      next.tier = ev.promoteTo.tier;
      next.tierName = ev.promoteTo.tierName;
      next.rr -= 100;
    }
    state = next;

    const fmtSigned = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}`;
    cancels.push(tweenNumber(el.net, prev.net, next.net, { format: fmtSigned }));
    cancels.push(tweenNumber(el.kd, prev.kd, next.kd, { format: (v) => v.toFixed(2) }));
    cancels.push(tweenNumber(el.hs, prev.hs, next.hs));
    el.wins.textContent = String(next.wins);
    el.losses.textContent = String(next.losses);

    const win = ev.result === 'win';
    el.event.className = `hud__event ${win ? 'is-win' : 'is-loss'}`;
    el.event.textContent = `${win ? 'Victory' : 'Defeat'} ${fmtSigned(ev.rr)} RR`;
    pulseClass(el.event, 'is-shown', 2600);
    pulseClass(el.hud, win ? 'hud--gain' : 'hud--loss', 1200);

    if (ev.promoteTo) {
      // Fill to 100, then roll over into the new rank.
      cancels.push(tweenNumber(el.rr, prev.rr, 100, { duration: 500 }));
      setBar(100);
      const t = setTimeout(() => {
        if (stopped) return;
        el.tier.textContent = next.tierName;
        setEmblem(next.tier);
        el.bar.classList.add('no-anim');
        setBar(0);
        void el.bar.offsetWidth;
        el.bar.classList.remove('no-anim');
        setBar(next.rr);
        cancels.push(tweenNumber(el.rr, 0, next.rr, { duration: 500 }));
        el.event.textContent = `Promoted · ${next.tierName}`;
        el.event.className = 'hud__event is-promo';
        pulseClass(el.event, 'is-shown', 2600);
        pulseClass(el.hud, 'hud--promote', 1600);
      }, prefersReducedMotion() ? 0 : 900);
      cancels.push(() => clearTimeout(t));
    } else {
      cancels.push(tweenNumber(el.rr, prev.rr, next.rr));
      setBar(next.rr);
    }
  };

  const timer = setInterval(step, 4200);
  const first = setTimeout(step, 1600);
  return () => {
    stopped = true;
    clearInterval(timer);
    clearTimeout(first);
    cancels.forEach((c) => c());
  };
}
