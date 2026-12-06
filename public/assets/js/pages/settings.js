import { html, mount, $, $$ } from '../core/dom.js';
import { prefs, ACCENTS } from '../core/prefs.js';
import { toast } from '../core/toast.js';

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

      <section class="card stack" id="account" aria-labelledby="account-title">
        <h2 id="account-title" class="card__title">Account &amp; connections</h2>
        <p class="muted">Sign in with Twitch, connect your Riot ID and manage your HenrikDev API key.</p>
        <span class="badge">Arrives in Phases 3 and 8</span>
      </section>

      <section class="card stack" id="privacy" aria-labelledby="privacy-title">
        <h2 id="privacy-title" class="card__title">Privacy &amp; data</h2>
        <p class="muted">Right now Overtier stores only your appearance settings, and only in this browser. Nothing is sent to our server.</p>
        <p class="muted">Once accounts exist you'll be able to download or permanently delete everything here.</p>
        <div><button type="button" class="btn btn--danger" data-clear>Clear data stored in this browser</button></div>
      </section>
    </div>
  `);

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
      if (!confirm('Clear all Overtier data stored in this browser? This resets your appearance settings.')) return;
      try {
        Object.keys(localStorage).filter((k) => k.startsWith('overtier.')).forEach((k) => localStorage.removeItem(k));
      } catch { /* ignore */ }
      prefs.reset();
      syncSwatches(prefs.get().accent);
      toast.success('Local data cleared');
    }
  });

  $('[data-custom-accent]', page).addEventListener('input', (e) => {
    prefs.set({ accent: e.target.value });
    syncSwatches(prefs.get().accent);
  });

  page.addEventListener('change', (e) => {
    if (e.target.name === 'motion') prefs.set({ motion: e.target.value });
  });
}
