// Runs before the page is drawn so the saved accent colour and motion setting
// apply immediately (no flash of the default colour). Kept tiny on purpose.
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('overtier.prefs.v1') || '{}');
    var root = document.documentElement;
    if (/^#[0-9a-f]{6}$/i.test(p.accent || '')) {
      root.style.setProperty('--accent', p.accent);
      var n = parseInt(p.accent.slice(1), 16);
      var lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
      root.style.setProperty('--accent-ink', lum > 0.55 ? '#0b0d12' : '#ffffff');
    }
    if (p.motion === 'reduced' || p.motion === 'full') root.dataset.motion = p.motion;
  } catch (e) { /* storage unavailable — defaults are fine */ }
})();
