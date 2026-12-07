import { html, mount, $, $$ } from '../core/dom.js';
import { prefs, ACCENTS, REFRESH_OPTIONS } from '../core/prefs.js';
import { toast } from '../core/toast.js';
import { account } from '../core/account.js';
import { lookupAccount } from '../core/player-data.js';
import { describeError } from '../core/errors.js';
import { auth } from '../core/auth.js';

const REGIONS = [['eu', 'Europe'], ['na', 'North America'], ['ap', 'Asia Pacific'], ['kr', 'Korea'], ['br', 'Brazil'], ['latam', 'Latin America']];
const regionLabel = (id) => REGIONS.find(([r]) => r === id)?.[1] ?? id;

export function render(page) {
  const p = prefs.get();

  mount(page, html`
    <header class="page__head">
      <div>
        <span class="eyebrow">System</span>
        <h1>Settings</h1>
        <p>Appearance settings are saved in this browser. Account, API and overlay settings arrive with sign-in.</p>
      </div>
    </header>

    <div class="settings">
      <section class="card card--tick stack" aria-labelledby="appearance-title">
        <h2 id="appearance-title" class="card__title">Appearance</h2>

        <div class="field">
          <span class="field__label" id="accent-label">Accent colour</span>
          <div class="row">
            <div class="swatches" role="group" aria-labelledby="accent-label">
              ${ACCENTS.map((a) => html`
                <button type="button" class="swatch" style="--sw:${a.hex}" data-accent="${a.hex}"
                  aria-pressed="${String(a.hex === p.accent)}" aria-label="${a.name}" title="${a.name}"></button>`)}
            </div>
            <label class="custom-colour">
              <input type="color" value="${p.accent}" data-custom-accent aria-label="Custom accent colour">
              <span class="field__hint">Custom</span>
            </label>
          </div>
        </div>

        <div class="field">
          <span class="field__label" id="motion-label">Motion</span>
          <div class="seg" role="radiogroup" aria-labelledby="motion-label">
            ${[['system', 'Match system'], ['reduced', 'Reduced'], ['full', 'Full']].map(([v, label]) => html`
              <label><input type="radio" name="motion" value="${v}" ${p.motion === v ? html`checked` : ''}><span>${label}</span></label>`)}
          </div>
          <span class="field__hint">Reduced turns off page transitions, shimmer and counters. This applies to the website; overlays have their own animation setting.</span>
        </div>

        <div class="row">
          <button type="button" class="btn" data-test-toast>Preview a notification</button>
          <button type="button" class="btn btn--ghost" data-reset>Reset appearance</button>
        </div>
      </section>

      <section class="card stack" aria-labelledby="live-title">
        <h2 id="live-title" class="card__title">Live updates</h2>
        <div class="field">
          <span class="field__label" id="refresh-label">Check for new matches every</span>
          <div class="seg" role="radiogroup" aria-labelledby="refresh-label">
            ${REFRESH_OPTIONS.map((s) => html`
              <label><input type="radio" name="refresh" value="${s}" ${p.refresh === s ? html`checked` : ''}><span>${s < 60 ? `${s} s` : s === 60 ? '1 min' : `${s / 60} min`}</span></label>`)}
          </div>
          <span class="field__hint">Stats are shared by everyone and refreshed at most once a minute on our server, so 1 minute is the sweet spot. Updates pause while the tab is hidden.</span>
        </div>
      </section>

      <section class="card stack" id="account" aria-labelledby="account-title">
        <h2 id="account-title" class="card__title">VALORANT account</h2>
        <div data-account></div>
      </section>


      <section class="card stack" id="twitch" aria-labelledby="twitch-title">
        <h2 id="twitch-title" class="card__title">Twitch account</h2>
        <div data-twitch><div class="skel" style="height:40px"></div></div>
      </section>

      <section class="card stack" id="privacy" aria-labelledby="privacy-title">
        <h2 id="privacy-title" class="card__title">Privacy &amp; data</h2>
        <p class="muted">In this browser, Overtier stores your appearance settings, your connected Riot ID and a copy of your last stats (so they still show if you go offline).</p>
        <p class="muted">To fetch your stats, our server sends your Riot ID or player ID to the HenrikDev API. Your Riot password is never asked for. Our server keeps stats in a short-lived cache only.</p>
        <div><button type="button" class="btn btn--danger" data-clear>Clear data stored in this browser</button></div>
      </section>
    </div>
  `);

  // ── VALORANT account ───────────────────────────────────────────────────
  const acctRoot = $('[data-account]', page);

  function drawAccount() {
    const a = account.get();
    if (a) {
      mount(acctRoot, html`
        <div class="connected">
          <div class="player__avatar" aria-hidden="true">${a.name.slice(0, 1).toUpperCase()}</div>
          <div class="connected__body">
            <div class="connected__name">${a.name}<span class="player__tag">#${a.tag}</span></div>
            <div class="muted small">${regionLabel(a.region)} · ${a.platform === 'console' ? 'Console' : 'PC'} · connected ${new Date(a.consentAt).toLocaleDateString()}</div>
          </div>
          <span class="badge badge--ok"><span class="dot"></span>Connected</span>
        </div>
        <div class="row">
          <a class="btn btn--primary" href="/dashboard">Open dashboard</a>
          <button type="button" class="btn btn--danger" data-disconnect>Disconnect</button>
        </div>`);
      return;
    }

    mount(acctRoot, html`
      <p class="muted">Connect the account whose stats you want on stream. You only need your Riot ID, never your password.</p>
      <form class="account-form stack" data-account-form novalidate>
        <div class="field">
          <label class="field__label" for="riot-id">Riot ID</label>
          <input class="input" id="riot-id" name="riotId" placeholder="Name#TAG" autocomplete="off" spellcheck="false" maxlength="24" required>
          <span class="field__hint">Exactly as shown in VALORANT, including the # and tag. Spaces and special characters are fine.</span>
        </div>
        <div class="account-form__row">
          <div class="field">
            <label class="field__label" for="region">Region</label>
            <select class="select" id="region" name="region">
              <option value="auto">Detect automatically</option>
              ${REGIONS.map(([v, l]) => html`<option value="${v}">${l}</option>`)}
            </select>
          </div>
          <div class="field">
            <span class="field__label" id="platform-label">Platform</span>
            <div class="seg" role="radiogroup" aria-labelledby="platform-label">
              <label><input type="radio" name="platform" value="pc" checked><span>PC</span></label>
              <label><input type="radio" name="platform" value="console"><span>Console</span></label>
            </div>
          </div>
        </div>
        <label class="consent">
          <input type="checkbox" name="consent" required>
          <span>This is my account (or I have the player's permission), and I agree to Overtier fetching its competitive stats and showing them on this site and on my stream.</span>
        </label>
        <div class="form-error" data-form-error role="alert" hidden></div>
        <div><button type="submit" class="btn btn--primary" data-submit>Find &amp; connect</button></div>
      </form>`);
  }

  acctRoot.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const errBox = $('[data-form-error]', form);
    const submit = $('[data-submit]', form);
    const showError = (title, message) => {
      mount(errBox, html`<strong>${title}</strong> ${message}`);
      errBox.hidden = false;
    };
    errBox.hidden = true;

    const riotId = form.riotId.value.trim();
    if (!/^.{3,16}#.{3,5}$/u.test(riotId)) {
      const e2 = describeError('bad_input');
      form.riotId.focus();
      return showError(e2.title + '.', e2.message);
    }
    if (!form.consent.checked) return showError('Consent needed.', 'Please confirm you have permission to show this account\'s stats.');

    submit.disabled = true;
    submit.textContent = 'Searching…';
    try {
      const found = await lookupAccount(riotId);
      const chosen = form.region.value;
      const region = chosen === 'auto' ? found.region : chosen;
      if (!['eu', 'na', 'ap', 'kr', 'br', 'latam'].includes(region)) {
        return showError("Couldn't detect the region.", 'Please choose your region from the list and try again.');
      }
      account.set({
        puuid: found.puuid, name: found.name, tag: found.tag, region,
        platform: form.platform.value, consentAt: new Date().toISOString(),
      });
      toast.success('Account connected', `${found.name}#${found.tag} · ${regionLabel(region)}`);
      drawAccount();
    } catch (err) {
      const d = describeError(err.code);
      showError(d.title + '.', d.message);
    } finally {
      if (submit.isConnected) { submit.disabled = false; submit.textContent = 'Find & connect'; }
    }
  });

  acctRoot.addEventListener('click', (e) => {
    if (!e.target.closest('[data-disconnect]')) return;
    if (!confirm('Disconnect this VALORANT account from Overtier in this browser?')) return;
    account.clear();
    toast.info('Account disconnected');
    drawAccount();
  });

  drawAccount();

  // ── Twitch account (Phase 8) ────────────────────────────────────────────
  const twitchRoot = $('[data-twitch]', page);
  const AUTH_MESSAGES = {
    signed_in: ['success', 'Signed in with Twitch', 'Your sessions and bot link now follow your account.'],
    cancelled: ['info', 'Sign-in cancelled', 'Nothing was changed.'],
    state_mismatch: ['error', 'Sign-in could not be verified', 'Please try again. If it keeps happening, clear cookies for this site.'],
    failed: ['error', 'Sign-in failed', 'Twitch did not complete the sign-in. Please try again.'],
    not_configured: ['warning', 'Twitch sign-in is not set up yet', 'The site owner needs to add the Twitch Client ID and Secret in Cloudflare.'],
  };

  async function drawTwitch() {
    const { configured, user } = await auth.me(true);
    if (user) {
      mount(twitchRoot, html`
        <div class="connected">
          ${user.avatar ? html`<img class="player__avatar player__avatar--card" src="${user.avatar}" alt="" width="52" height="52">` : html`<div class="player__avatar" aria-hidden="true">${user.displayName.slice(0, 1).toUpperCase()}</div>`}
          <div class="connected__body"><div class="connected__name">${user.displayName}</div><div class="muted small">Signed in with Twitch (twitch.tv/${user.login})</div></div>
          <span class="badge badge--ok"><span class="dot"></span>Signed in</span>
        </div>
        <p class="muted small">Your sessions, OBS links and chat-command link belong to your account, so they work on any computer where you sign in. Overtier does not keep any access to your Twitch account.</p>
        <div class="row">
          <button type="button" class="btn" data-logout>Sign out</button>
          <button type="button" class="btn btn--ghost btn--danger" data-delete-account>Delete account and data</button>
        </div>`);
      return;
    }
    mount(twitchRoot, html`
      <p class="muted">Sign in to keep your sessions, OBS links and chat commands on your account instead of only this browser. You log in on Twitch's own page; Overtier never sees your password and keeps no access to your Twitch account afterwards.</p>
      ${configured
        ? html`<div><a class="btn btn--primary btn--twitch" href="${auth.loginUrl}" data-external>Sign in with Twitch</a></div>`
        : html`<span class="badge">Not set up yet: the Twitch app keys need adding in Cloudflare</span>`}`);
  }

  twitchRoot.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.matches('[data-logout]')) {
      await auth.logout().catch(() => {});
      toast.info('Signed out');
      drawTwitch();
    } else if (b.matches('[data-delete-account]')) {
      if (!confirm('Delete your Overtier account? This permanently deletes your sessions and history, your chat-command link and your OBS links. It cannot be undone.')) return;
      try {
        await auth.deleteAccount();
        toast.success('Account deleted', 'Everything linked to it has been removed.');
      } catch (err) {
        toast.error('Could not delete the account', err.message);
      }
      drawTwitch();
    }
  });

  // Coming back from Twitch: show the result, then link this browser's data to the account.
  const authResult = new URLSearchParams(location.search).get('auth');
  if (authResult && AUTH_MESSAGES[authResult]) {
    const [tone, title, msg] = AUTH_MESSAGES[authResult];
    toast[tone](title, msg);
    history.replaceState({}, '', '/settings#twitch');
    if (authResult === 'signed_in') auth.adopt().catch(() => {});
  }
  drawTwitch();

  const syncSwatches = (hex) => {
    $$('[data-accent]', page).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.accent === hex)));
    $('[data-custom-accent]', page).value = hex;
  };

  page.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-accent]');
    if (sw) {
      prefs.set({ accent: sw.dataset.accent });
      syncSwatches(sw.dataset.accent);
      return;
    }
    if (e.target.closest('[data-test-toast]')) {
      toast.success('Notifications look like this', 'They stack in the corner and dismiss themselves.');
    } else if (e.target.closest('[data-reset]')) {
      prefs.reset();
      syncSwatches(prefs.get().accent);
      $(`input[name="motion"][value="system"]`, page).checked = true;
      toast.info('Appearance reset', 'Back to the default Volt accent.');
    } else if (e.target.closest('[data-clear]')) {
      if (!confirm('Clear all Overtier data stored in this browser? This disconnects your account and resets your appearance settings.')) return;
      try {
        Object.keys(localStorage).filter((k) => k.startsWith('overtier.')).forEach((k) => localStorage.removeItem(k));
      } catch { /* ignore */ }
      prefs.reset();
      syncSwatches(prefs.get().accent);
      drawAccount();
      toast.success('Local data cleared');
    }
  });

  $('[data-custom-accent]', page).addEventListener('input', (e) => {
    prefs.set({ accent: e.target.value });
    syncSwatches(prefs.get().accent);
  });

  page.addEventListener('change', (e) => {
    if (e.target.name === 'motion') prefs.set({ motion: e.target.value });
    if (e.target.name === 'refresh') {
      prefs.set({ refresh: Number(e.target.value) });
      toast.success('Saved', `Checking for new matches every ${e.target.parentElement.textContent.trim()}.`);
    }
  });

}
