import { html, mount } from '../core/dom.js';

export function render(page) {
  mount(page, html`
    <header class="page__head">
      <div>
        <span class="eyebrow">Help</span>
        <h1>Help &amp; documentation</h1>
        <p>Short guides for every part of Overtier. More guides are added as each feature ships.</p>
      </div>
    </header>

    <div class="docs">
      <nav class="docs__toc card" aria-label="On this page">
        <a href="#api-key">Get a HenrikDev API key</a>
        <a href="#connect">Connect your account</a>
        <a href="#overlay">Create an overlay</a>
        <a href="#obs">Add it to OBS</a>
        <a href="#commands">Twitch chat commands</a>
      </nav>

      <div class="docs__body">
        <article class="card doc" id="api-key">
          <h2>Get a HenrikDev API key</h2>
          <p class="muted">Overtier reads competitive stats through the HenrikDev VALORANT API, a free, unofficial community service.</p>
          <ol>
            <li>Join the HenrikDev Discord server, which is linked from the <a href="https://github.com/Henrik-3/unofficial-valorant-api" target="_blank" rel="noopener noreferrer">project page on GitHub</a>. Key generation requires it.</li>
            <li>Open the <a href="https://api.henrikdev.xyz/dashboard/" target="_blank" rel="noopener noreferrer">HenrikDev dashboard</a> and sign in.</li>
            <li>Go to <strong>API Keys</strong> and create a <strong>Basic</strong> key (30 requests per minute, issued instantly).</li>
            <li>Keep the key private. Never paste it into chat, OBS or a public file.</li>
          </ol>
          <p class="note">Where the key goes depends on Phase 3. The site owner's key is stored as a Cloudflare secret, and users will be able to add their own key, which is stored encrypted.</p>
        </article>

        <article class="card doc" id="connect">
          <h2>Connect your account</h2>
          <p class="muted">You'll enter your Riot ID (for example <code>Name#TAG</code>), your region and PC or console. Overtier never asks for your Riot password.</p>
          <span class="badge">Arrives in Phase 3</span>
        </article>

        <article class="card doc" id="overlay">
          <h2>Create an overlay</h2>
          <ol>
            <li>Connect your VALORANT account in <a href="/settings#account">Settings</a>.</li>
            <li>Open <a href="/studio">HUD Studio</a> and pick a template on the left.</li>
            <li>Drag it into place on the 1920 × 1080 canvas and style it in the panel on the right.</li>
            <li>Give it a name and click <strong>Save</strong>.</li>
            <li>Under <strong>Use in OBS</strong>, click <strong>Create OBS link</strong>, then <strong>Copy</strong>.</li>
          </ol>
          <p class="note">Each saved preset can have its own link. Saving changes later updates OBS automatically within about 30 seconds.</p>
        </article>

        <article class="card doc" id="obs">
          <h2>Add an overlay to OBS Studio</h2>
          <ol>
            <li>In OBS, find the <strong>Sources</strong> panel, click <strong>+</strong> and choose <strong>Browser</strong>.</li>
            <li>Name it (for example "Overtier rank") and click <strong>OK</strong>.</li>
            <li>Paste your overlay link into <strong>URL</strong>.</li>
            <li>Set <strong>Width 1920</strong> and <strong>Height 1080</strong>. The overlay keeps the position you chose in HUD Studio. With a 2560 × 1440 canvas, use 2560 × 1440 instead and it scales to fit.</li>
            <li>Leave <strong>Custom CSS</strong> empty, because the page is already transparent.</li>
            <li>Leave <strong>Shutdown source when not visible</strong> and <strong>Refresh browser when scene becomes active</strong> unticked, so the overlay is ready instantly when you switch scenes.</li>
            <li>Click <strong>OK</strong>.</li>
          </ol>
          <p class="note">In Streamlabs Desktop the steps are the same: click <strong>+</strong> in Sources, then <strong>Browser Source</strong>.</p>
          <p class="muted">Good to know:</p>
          <ul class="doc__list">
            <li>The overlay updates by itself every 30 seconds and works while this website is closed.</li>
            <li>Animations play only for new matches. Refreshing OBS never replays an old one.</li>
            <li>If the stats service is briefly down, your last stats stay on screen with a small amber dot.</li>
            <li>Treat the link like a password. If it leaks, click <strong>Regenerate</strong> in HUD Studio. The old link stops working immediately.</li>
          </ul>
        </article>

        <article class="card doc" id="commands">
          <h2>Twitch chat commands</h2>
          <ol>
            <li>Open the <a href="/commands">Command Centre</a> and click <strong>Create bot link</strong>.</li>
            <li>Choose your bot: Nightbot, StreamElements or Streamer.bot. Step-by-step instructions appear on the page.</li>
            <li>For Nightbot and StreamElements, click <strong>Copy … command</strong> next to each command and paste it into your Twitch chat.</li>
            <li>Edit any reply and click <strong>Save replies</strong>. Changes apply immediately, with no need to re-add the commands.</li>
          </ol>
          <p class="note">Commands: !rank, !rr, !peak, !wl, !kd, !hs, !winrate, !lastgame, !session and !rankup. Replies are always one short line and can never start with "/" or ".", so they can't trigger moderator commands.</p>
        </article>
      </div>
    </div>
  `);
}
