// Shared layout for pages that are designed but not built yet.
// Shows what the page will do, which phase delivers it, and a skeleton preview.
import { html, mount } from '../core/dom.js';

/**
 * @param {HTMLElement} page
 * @param {{eyebrow:string, title:string, intro:string, phase:number, points:string[], skeleton:'dashboard'|'studio'|'list'|'grid'|'commands'}} o
 */
export function renderSoon(page, o) {
  mount(page, html`
    <header class="page__head">
      <div>
        <span class="eyebrow">${o.eyebrow}</span>
        <h1>${o.title}</h1>
        <p>${o.intro}</p>
      </div>
      <span class="badge">Arrives in Phase ${o.phase}</span>
    </header>

    <div class="soon">
      <div class="soon__preview card" aria-hidden="true">${SKELETONS[o.skeleton] ?? SKELETONS.list}</div>
      <aside class="card card--tick soon__plan">
        <h2 class="card__title">What this page will do</h2>
        <ul class="checklist">${o.points.map((p) => html`<li>${p}</li>`)}</ul>
      </aside>
    </div>
  `);
}

const s = (w, h, extra = '') => html`<div class="skel" style="width:${w};height:${h}px;${extra}"></div>`;

const SKELETONS = {
  dashboard: html`
    <div class="sk-row">${s('64px', 64, 'border-radius:14px')}<div class="sk-col">${s('180px', 18)}${s('120px', 12)}</div></div>
    <div class="sk-grid4">${[1, 2, 3, 4].map(() => html`<div class="sk-tile">${s('50%', 10)}${s('70%', 22)}</div>`)}</div>
    <div class="sk-split">${s('100%', 160)}${s('100%', 160)}</div>`,
  studio: html`
    <div class="sk-studio">${s('100%', 260)}<div class="sk-col">${[1, 2, 3, 4, 5, 6].map(() => s('100%', 26))}</div></div>`,
  list: html`<div class="sk-col">${[1, 2, 3, 4, 5].map(() => html`<div class="sk-row">${s('36px', 36, 'border-radius:8px')}<div class="sk-col" style="flex:1">${s('60%', 12)}${s('35%', 10)}</div>${s('56px', 20)}</div>`)}</div>`,
  grid: html`<div class="sk-grid3">${[1, 2, 3, 4, 5, 6].map(() => html`<div class="sk-col">${s('100%', 96)}${s('60%', 12)}</div>`)}</div>`,
  commands: html`<div class="sk-col">${[1, 2, 3, 4].map(() => html`<div class="sk-row">${s('80px', 26)}${s('100%', 26)}</div>`)}</div>`,
};
