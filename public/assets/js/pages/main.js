// Website entry point.
import { startRouter } from './core/router.js';
import { applyPrefs } from './core/prefs.js';
import { account } from './core/account.js';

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

// Sidebar account indicator (textContent only: names are never parsed as HTML).
function updateAccountChip(a) {
  const chip = document.querySelector('[data-account-chip]');
  if (!chip) return;
  chip.querySelector('[data-chip-avatar]').textContent = a ? a.name.slice(0, 1).toUpperCase() : '?';
  chip.querySelector('[data-chip-name]').textContent = a ? `${a.name}#${a.tag}` : 'No account';
  chip.querySelector('[data-chip-sub]').textContent = a ? `Connected · ${a.region.toUpperCase()} · ${a.platform === 'console' ? 'Console' : 'PC'}` : 'Connect your Riot ID';
  chip.classList.toggle('is-connected', Boolean(a));
}
updateAccountChip(account.get());
account.subscribe(updateAccountChip);

document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });

startRouter(document.querySelector('[data-outlet]'));
