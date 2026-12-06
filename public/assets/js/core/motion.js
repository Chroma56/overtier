// Lightweight animation helpers (no libraries). All respect reduced-motion.
import { prefersReducedMotion } from './prefs.js';

/** Count a number from `from` to `to`, writing it into `el`. Returns a cancel function. */
export function tweenNumber(el, from, to, { duration = 700, format = (v) => String(Math.round(v)) } = {}) {
  if (prefersReducedMotion() || from === to) {
    el.textContent = format(to);
    return () => {};
  }
  let raf = 0;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(from + (to - from) * eased);
    if (t < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}

/** Re-trigger a CSS animation class on an element. */
export function pulseClass(el, cls, ms = 1200) {
  el.classList.remove(cls);
  void el.offsetWidth; // restart the animation
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}
