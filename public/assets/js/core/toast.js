// Custom notification system.
// Usage: toast.success('Saved', 'Your overlay is live.')

const ICONS = { success: 'check', error: 'alert', warning: 'alert', info: 'info' };
const MAX_VISIBLE = 4;

function region() {
  return document.querySelector('[data-toasts]');
}

function svgIcon(name, cls) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function show(type, title, message = '', { timeout = type === 'error' ? 8000 : 4500 } = {}) {
  const root = region();
  if (!root) return () => {};

  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const body = document.createElement('div');
  const t = document.createElement('div');
  t.className = 'toast__title';
  t.textContent = title; // textContent: never interpreted as HTML
  body.append(t);
  if (message) {
    const m = document.createElement('div');
    m.className = 'toast__msg';
    m.textContent = message;
    body.append(m);
  }

  const close = document.createElement('button');
  close.className = 'toast__close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Dismiss notification');
  close.append(svgIcon('x', 'toast__icon'));

  el.append(svgIcon(ICONS[type] ?? 'info', 'toast__icon'), body, close);
  root.append(el);

  while (root.children.length > MAX_VISIBLE) root.firstElementChild.remove();

  let timer = timeout > 0 ? setTimeout(dismiss, timeout) : null;
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('mouseleave', () => { if (timeout > 0) timer = setTimeout(dismiss, 2000); });
  close.addEventListener('click', dismiss);

  function dismiss() {
    clearTimeout(timer);
    if (!el.isConnected || el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 400); // fallback when animations are disabled
  }
  return dismiss;
}

export const toast = {
  success: (title, msg, opts) => show('success', title, msg, opts),
  error: (title, msg, opts) => show('error', title, msg, opts),
  warning: (title, msg, opts) => show('warning', title, msg, opts),
  info: (title, msg, opts) => show('info', title, msg, opts),
};
