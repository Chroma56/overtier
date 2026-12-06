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
          <p class="muted">Pick a template in HUD Studio, style it, then save it to get a private browser-source link.</p>
          <span class="badge">Arrives in Phase 5</span>
        </article>

        <article class="card doc" id="obs">
          <h2>Add an overlay to OBS Studio</h2>
          <ol>
            <li>In OBS, find the <strong>Sources</strong> panel, click <strong>+</strong> and choose <strong>Browser</strong>.</li>
            <li>Name it (for example "Overtier rank") and click <strong>OK</strong>.</li>
            <li>Paste your overlay link into <strong>URL</strong>.</li>
            <li>Set <strong>Width</strong> and <strong>Height</strong> to the size shown in HUD Studio. Use 1920 × 1080 for a full-screen layout.</li>
            <li>Leave <strong>Custom CSS</strong> empty, because the overlay is already transparent.</li>
            <li>Click <strong>OK</strong>, then drag the source where you want it.</li>
          </ol>
          <p class="note">In Streamlabs Desktop, the steps are the same: Add Source, then Browser Source. Treat your link like a password. If it leaks, regenerate it in HUD Studio.</p>
        </article>

        <article class="card doc" id="commands">
          <h2>Twitch chat commands</h2>
          <p class="muted">Setup steps for Nightbot, StreamElements and Streamer.bot.</p>
          <span class="badge">Arrives in Phase 8</span>
        </article>
      </div>
    </div>
  `);
}
