// Twitch Command Centre: edit chat command replies, preview them, copy bot setup.
import { html, mount, icon, $, $$ } from '../core/dom.js';
import { account } from '../core/account.js';
import { toast } from '../core/toast.js';
import { describeError } from '../core/errors.js';
import { loadDashboard } from '../core/player-data.js';
import { botLink } from '../core/botlink.js';
import { demoDashboard } from '../data/demo.js';
import { COMMANDS, COMMAND_IDS, PLACEHOLDERS, sanitizeTemplates, buildCommandValues, renderReply } from '../shared/commands.js';

const BOTS = {
  nightbot: { label: 'Nightbot', add: (cmd, url) => `!commands add !${cmd} $(urlfetch ${url})` },
  streamelements: { label: 'StreamElements', add: (cmd, url) => `!command add !${cmd} $(customapi ${url})` },
  streamerbot: { label: 'Streamer.bot', add: (cmd, url) => url },
};

export async function render(page) {
  const acct = account.get();
  mount(page, html`
    <header class="page__head">
      <div>
        <span class="eyebrow">Stream</span>
        <h1>Twitch Command Centre</h1>
        <p>Chat commands that reply with your live VALORANT stats. Edit the replies, preview them, then add them to your chat bot.</p>
      </div>
    </header>
    <div data-body></div>`);
  const body = $('[data-body]', page);

  if (!acct) {
    mount(body, html`<div class="empty-state card"><span class="empty-state__icon empty-state__icon--info">${icon('info')}</span>
      <h2>Connect your VALORANT account</h2><p class="muted">Commands reply with the stats of the account you connect.</p>
      <a class="btn btn--primary" href="/settings#account">Connect account ${icon('arrow')}</a></div>`);
    return;
  }

  mount(body, html`<div class="skel" style="height:300px;border-radius:14px"></div>`);
  let data, link;
  try {
    [data, link] = await Promise.all([
      loadDashboard().catch((err) => err?.lastKnown ?? demoDashboard()),
      botLink.get(acct).catch((err) => { if (err.code === 'db_not_configured') throw err; return null; }),
    ]);
  } catch (err) {
    const d = describeError(err.code);
    mount(body, html`<div class="empty-state card"><h2>${d.title}</h2><p class="muted">${d.message}</p></div>`);
    return;
  }

  let templates = sanitizeTemplates(link?.templates);
  let token = link ? botLink.localToken(link.id) : null;
  let bot = localStorage.getItem('overtier.bot.v1') in BOTS ? localStorage.getItem('overtier.bot.v1') : 'nightbot';
  let dirty = false;
  const values = buildCommandValues(data);

  function draw() {
    mount(body, html`
      <section class="card card--tick cc-link" aria-labelledby="link-title">
        <h2 id="link-title" class="card__title">Your private bot link</h2>
        ${!link ? html`
          <p class="muted">Create a private link that your chat bot reads. It always answers with one short line of text, and it can't post moderator commands.</p>
          <div><button type="button" class="btn btn--primary" data-create>Create bot link</button></div>`
        : !token ? html`
          <p class="muted">Your bot link exists, but this browser doesn't have its secret address (it was created on another device, or browser data was cleared). Regenerate it to see a new address. You'll need to update your bot's commands afterwards.</p>
          <div class="row"><button type="button" class="btn btn--primary" data-regen>Regenerate link</button><button type="button" class="btn btn--ghost btn--danger" data-revoke>Revoke</button></div>`
        : html`
          <p class="muted">Treat this like a password: anyone with it can read your stats replies. If it leaks, regenerate it.</p>
          <div class="cc-url"><code>${botLink.url('•'.repeat(12), '<command>')}</code></div>
          <div class="row"><button type="button" class="btn btn--ghost" data-regen>Regenerate</button><button type="button" class="btn btn--ghost btn--danger" data-revoke>Revoke</button></div>`}
      </section>

      <section class="card cc-bots" aria-labelledby="bot-title">
        <div class="card__head"><h2 class="card__title" id="bot-title">Your chat bot</h2>
          <div class="seg" role="radiogroup" aria-label="Chat bot">
            ${Object.entries(BOTS).map(([id, b]) => html`<label><input type="radio" name="bot" value="${id}" ${bot === id ? html`checked` : ''}><span>${b.label}</span></label>`)}
          </div>
        </div>
        ${setupSteps()}
      </section>

      <div class="cc-list">
        ${COMMAND_IDS.map((id) => {
          const t = templates[id];
          return html`
            <article class="card cc-cmd ${t.enabled ? '' : 'is-off'}">
              <div class="cc-cmd__head">
                <div><span class="cc-cmd__name">!${id}</span> <span class="muted small">${COMMANDS[id].label}</span></div>
                <label class="cc-toggle"><input type="checkbox" data-enable="${id}" ${t.enabled ? html`checked` : ''}> On</label>
              </div>
              <label class="sr-only" for="tpl-${id}">Reply for !${id}</label>
              <textarea class="input cc-tpl" id="tpl-${id}" data-tpl="${id}" rows="2" maxlength="300">${t.text}</textarea>
              <div class="cc-preview"><span class="cc-preview__label">Preview</span><span data-preview="${id}">${renderReply(t.text, values)}</span></div>
              <div class="row">
                <button type="button" class="btn btn--ghost" data-default="${id}">Reset reply</button>
                ${token ? html`<button type="button" class="btn" data-copy="${id}">${bot === 'streamerbot' ? 'Copy URL' : `Copy ${BOTS[bot].label} command`}</button>` : ''}
              </div>
            </article>`;
        })}
      </div>

      <details class="card cc-help">
        <summary><strong>Placeholders you can use</strong> <span class="muted small">(click to show)</span></summary>
        <dl class="cc-ph">${Object.entries(PLACEHOLDERS).map(([k, label]) => html`<div><dt><code>{${k}}</code></dt><dd>${label} · <span class="muted">now: ${values[k] ?? '—'}</span></dd></div>`)}</dl>
      </details>

      <div class="cc-save">
        <span class="muted small" data-dirty>${data.source === 'demo' ? 'Previews use demo data (your stats could not be loaded).' : 'Previews use your live stats.'}</span>
        <button type="button" class="btn btn--primary" data-save ${link ? '' : html`disabled`} title="${link ? '' : 'Create your bot link first'}">Save replies</button>
      </div>`);
  }

  function setupSteps() {
    if (!token) return html`<p class="muted small">Create your bot link above to get copy-paste commands.</p>`;
    if (bot === 'nightbot') return html`<ol class="cc-steps">
      <li>Make sure Nightbot is in your channel (nightbot.tv → Join Channel), and in chat type <code>/mod nightbot</code>.</li>
      <li>For each command below, click <strong>Copy Nightbot command</strong> and paste it into your Twitch chat. Nightbot replies "Command added".</li>
      <li>Test it: type <code>!rank</code> in chat.</li></ol>`;
    if (bot === 'streamelements') return html`<ol class="cc-steps">
      <li>Make sure the StreamElements bot is in your channel and modded (<code>/mod streamelements</code>).</li>
      <li>For each command below, click <strong>Copy StreamElements command</strong> and paste it into your Twitch chat.</li>
      <li>Test it: type <code>!rank</code> in chat.</li></ol>`;
    return html`<ol class="cc-steps">
      <li>In Streamer.bot, open <strong>Actions</strong> and add an action, for example "Overtier rank".</li>
      <li>Add a sub-action <strong>Core → Network → Fetch URL</strong>. Paste the URL (button <strong>Copy URL</strong> below) and set <strong>Variable Name</strong> to <code>reply</code>.</li>
      <li>Add a sub-action <strong>Twitch → Chat → Send Message to Channel</strong> with the message <code>%reply%</code>.</li>
      <li>Under <strong>Commands</strong>, create <code>!rank</code> and point it to this action. Repeat for the other commands.</li></ol>`;
  }

  function refreshPreview(id) {
    const el = $(`[data-preview="${id}"]`, page);
    if (el) el.textContent = renderReply(templates[id].text, values);
  }
  function markDirty() {
    dirty = true;
    const el = $('[data-dirty]', page);
    if (el) el.textContent = link ? 'Unsaved changes. Click Save replies.' : 'Create your bot link to save these replies.';
  }

  async function act(fn, ok) {
    try { const r = await fn(); if (ok) toast.success(...ok); return r; } catch (err) { const d = describeError(err.code); toast.error(d.title, err.message || d.message); return undefined; }
  }

  page.addEventListener('input', (e) => {
    const id = e.target.dataset.tpl;
    if (!id) return;
    templates[id] = { ...templates[id], text: e.target.value };
    refreshPreview(id);
    markDirty();
  });
  page.addEventListener('change', (e) => {
    if (e.target.name === 'bot') { bot = e.target.value; localStorage.setItem('overtier.bot.v1', bot); draw(); return; }
    const id = e.target.dataset.enable;
    if (id) { templates[id] = { ...templates[id], enabled: e.target.checked }; e.target.closest('.cc-cmd').classList.toggle('is-off', !e.target.checked); markDirty(); }
  });
  page.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.default) {
      const id = b.dataset.default;
      templates[id] = { ...templates[id], text: COMMANDS[id].text };
      $(`[data-tpl="${id}"]`, page).value = COMMANDS[id].text;
      refreshPreview(id); markDirty();
    } else if (b.dataset.copy) {
      const id = b.dataset.copy;
      const text = BOTS[bot].add(id, botLink.url(token, id));
      try { await navigator.clipboard.writeText(text); toast.success('Copied', bot === 'streamerbot' ? 'Paste it into the Fetch URL sub-action.' : 'Paste it into your Twitch chat.'); }
      catch { window.prompt('Copy this:', text); }
    } else if (b.matches('[data-create]')) {
      const r = await act(() => botLink.create(acct, templates), ['Bot link created', 'Now copy the commands into your chat bot.']);
      if (r) { link = { id: r.id, templates: r.templates }; token = r.token; dirty = false; draw(); }
    } else if (b.matches('[data-regen]')) {
      if (!confirm('Create a new bot link? The current one stops working, so you will need to re-add the commands in your chat bot.')) return;
      const t = await act(() => botLink.regenerate(link.id), ['New link created', 'Re-add your commands in your chat bot.']);
      if (t) { token = t; draw(); }
    } else if (b.matches('[data-revoke]')) {
      if (!confirm('Revoke your bot link? Your chat commands will stop showing stats.')) return;
      const r = await act(async () => { await botLink.revoke(link.id); return true; }, ['Bot link revoked', '']);
      if (r) { link = null; token = null; draw(); }
    } else if (b.matches('[data-save]')) {
      const r = await act(() => botLink.save(link.id, templates), ['Replies saved', 'Your chat commands use them straight away.']);
      if (r) { templates = r.templates; dirty = false; const el = $('[data-dirty]', page); if (el) el.textContent = 'All changes saved.'; }
    }
  });

  const beforeUnload = (e) => { if (dirty && link) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);
  draw();
  return () => window.removeEventListener('beforeunload', beforeUnload);
}
