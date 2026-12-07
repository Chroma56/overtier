// Client-side router: swaps page content without reloading, so moving around
// the site feels instant. Each page's code is only downloaded when first opened.

import { html, mount } from './dom.js';
import { toast } from './toast.js';

/** layout: "marketing" = top bar, "app" = sidebar */
const ROUTES = [
  { path: '/', title: 'VALORANT streaming toolkit', layout: 'marketing', load: () => import('../pages/home.js') },
  { path: '/dashboard', title: 'Dashboard', layout: 'app', load: () => import('../pages/dashboard.js') },
  { path: '/studio', title: 'HUD Studio', layout: 'app', load: () => import('../pages/studio.js') },
  { path: '/match', title: 'Match', layout: 'app', load: () => import('../pages/match.js') },
  { path: '/library', title: 'Overlay Library', layout: 'app', load: () => import('../pages/library.js') },
  { path: '/session', title: 'Session Tracker', layout: 'app', load: () => import('../pages/session.js') },
  { path: '/commands', title: 'Command Centre', layout: 'app', load: () => import('../pages/commands.js') },
  { path: '/settings', title: 'Settings', layout: 'app', load: () => import('../pages/settings.js') },
  { path: '/status', title: 'Status', layout: 'app', load: () => import('../pages/status.js') },
  { path: '/help', title: 'Help & Docs', layout: 'app', load: () => import('../pages/help.js') },
];
const NOT_FOUND = { path: '*', title: 'Not found', layout: 'app', load: () => import('../pages/not-found.js') };

let outlet;
let cleanup = null;
let renderId = 0;

function normalise(pathname) {
  const p = pathname.replace(/\/+$/, '');
  return p === '' ? '/' : p;
}

function setActiveNav(path) {
  for (const a of document.querySelectorAll('[data-nav] a')) {
    const target = normalise(new URL(a.href).pathname);
    if (target === path) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

async function render() {
  const id = ++renderId;
  const path = normalise(location.pathname);
  const route = ROUTES.find((r) => r.path === path) ?? NOT_FOUND;

  document.body.dataset.layout = route.layout;
  document.body.classList.remove('nav-open');
  setActiveNav(path);

  // Show a skeleton only if the page takes a moment to load (avoids flicker).
  const skelTimer = setTimeout(() => {
    if (id === renderId) mount(outlet, html`<div class="page" aria-busy="true"><div class="skel" style="height:28px;width:220px"></div><div class="skel" style="height:180px;margin-top:24px"></div></div>`);
  }, 150);

  try {
    const mod = await route.load();
    if (id !== renderId) return; // user already navigated elsewhere
    clearTimeout(skelTimer);
    if (typeof cleanup === 'function') cleanup();
    cleanup = null;

    const page = document.createElement('div');
    page.className = 'page';
    outlet.replaceChildren(page);
    document.title = `${route.title} · Overtier`;
    cleanup = (await mod.render(page, { navigate })) ?? null;

    if (location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
      outlet.focus({ preventScroll: true }); // screen readers announce the new page
    }
  } catch (err) {
    clearTimeout(skelTimer);
    console.error(err);
    mount(outlet, html`<div class="page"><h1>Page failed to load</h1><p class="muted" style="margin-top:8px">Check your connection and try again.</p><button class="btn" style="margin-top:16px" type="button" data-reload>Reload</button></div>`);
    outlet.querySelector('[data-reload]')?.addEventListener('click', () => location.reload());
    toast.error('Page failed to load', 'Check your connection and try again.');
  }
}

export function navigate(to) {
  const url = new URL(to, location.origin);
  if (url.href === location.href) return;
  history.pushState({}, '', url);
  render();
}

export function startRouter(outletEl) {
  outlet = outletEl;

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === '_blank' || a.hasAttribute('download') || a.dataset.external !== undefined) return;
    const url = new URL(a.href);
    if (url.origin !== location.origin) return;
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/overlay/')) return;

    e.preventDefault();
    // Same-page anchor (e.g. /#features while on /): just scroll.
    if (normalise(url.pathname) === normalise(location.pathname) && url.hash) {
      history.replaceState({}, '', url);
      document.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
      document.body.classList.remove('nav-open');
      return;
    }
    navigate(url.pathname + url.search + url.hash);
  });

  window.addEventListener('popstate', render);
  render();
}
