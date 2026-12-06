import { html, mount, icon } from '../core/dom.js';

export function render(page) {
  mount(page, html`
    <div class="empty">
      <span class="eyebrow">404</span>
      <h1>This page doesn't exist</h1>
      <p class="muted">The link may be old or mistyped.</p>
      <a class="btn btn--primary" href="/">Back to home ${icon('arrow')}</a>
    </div>
  `);
}
