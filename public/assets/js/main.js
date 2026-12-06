// Website entry point.
import { startRouter } from './core/router.js';
import { applyPrefs } from './core/prefs.js';

applyPrefs();

// Mobile navigation drawer.
const menuBtn = document.querySelector('[data-menu]');
const scrim = document.querySelector('[data-scrim]');
function setNav(open) {
  document.body.classList.toggle('nav-open', open);
  menuBtn?.setAttribute('aria-expanded', String(open));
}
menuBtn?.addEventListener('click', () => setNav(!document.body.classList.contains('nav-open')));
scrim?.addEventListener('click', () => setNav(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setNav(false); });

document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });

startRouter(document.querySelector('[data-outlet]'));
