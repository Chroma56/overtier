// HUD Studio: visual overlay editor.
import { html, mount, icon, $, $$ } from '../core/dom.js';
import { toast } from '../core/toast.js';
import { account } from '../core/account.js';
import { loadDashboard } from '../core/player-data.js';
import { loadTiers } from '../core/tiers.js';
import { demoDashboard } from '../data/demo.js';
import { tierName } from '../shared/ranks.js';
import { TEMPLATES } from '../overlay/templates.js';
import { createOverlay } from '../overlay/renderer.js';
import { STATS, FONTS, LIMITS, defaultConfig, sanitizeConfig, buildOverlayData } from '../overlay/model.js';
import { presets } from '../overlay/presets.js';
import { links } from '../overlay/links.js';
import { describeError } from '../core/errors.js';

const CANVAS = { w: 1920, h: 1080 };
const MARGIN = 24;          // safe margin used by alignment buttons
const SNAP_GRID = 8;
const SNAP_DIST = 10;
const HISTORY_MAX = 100;

const pctFmt = (v) => `${Math.round(v * 100)}%`;
const pxFmt = (v) => `${v}px`;

// Inspector fields. `k` is a path inside the config ("style.radius" or "scale").
const SECTIONS = [
  { title: 'Colours', fields: [
    { k: 'style.bg', type: 'color', label: 'Background' },
    { k: 'style.bgOpacity', type: 'range', label: 'Background opacity', step: 0.01, fmt: pctFmt },
    { k: 'style.accent', type: 'color', label: 'Accent' },
    { k: 'style.text', type: 'color', label: 'Text' },
    { k: 'style.borderColor', type: 'color', label: 'Border colour' },
    { k: 'style.borderOpacity', type: 'range', label: 'Border opacity', step: 0.01, fmt: pctFmt },
  ] },
  { title: 'Typography', fields: [
    { k: 'style.font', type: 'select', label: 'Font', options: Object.entries(FONTS).map(([v, f]) => [v, f.label]) },
    { k: 'style.fontSize', type: 'range', label: 'Text size', step: 1, fmt: pxFmt },
    { k: 'style.fontWeight', type: 'select', label: 'Weight', options: [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']] },
  ] },
  { title: 'Shape & effects', fields: [
    { k: 'style.radius', type: 'range', label: 'Corner radius', step: 1, fmt: pxFmt },
    { k: 'style.borderWidth', type: 'range', label: 'Border thickness', step: 1, fmt: pxFmt },
    { k: 'style.shadow', type: 'range', label: 'Shadow', step: 1, fmt: pxFmt },
    { k: 'style.glow', type: 'range', label: 'Accent glow', step: 1, fmt: pxFmt },
    { k: 'style.padding', type: 'range', label: 'Padding', step: 1, fmt: pxFmt },
    { k: 'style.gap', type: 'range', label: 'Spacing', step: 1, fmt: pxFmt },
    { k: 'style.iconSize', type: 'range', label: 'Rank icon size', step: 1, fmt: pxFmt },
  ] },
];

const TESTS = [
  ['win', 'Victory'], ['loss', 'Defeat'], ['promotion', 'Rank up'], ['demotion', 'Rank down'],
  ['rrUp', 'RR gained'], ['rrDown', 'RR lost'], ['session', 'Session update'], ['leaderboard', 'Leaderboard'],
];

export async function render(page) {
  page.classList.add('page--wide');

  // ── state ──
  const draft = presets.loadDraft(TEMPLATES);
  let cfg = draft?.config ?? defaultConfig('dossier', TEMPLATES);
  let presetId = draft?.presetId ?? null;
  let historyStack = [JSON.stringify(cfg)];
  let hIndex = 0;
  let zoom = 'fit';
  let scene = 'game';
  let snap = true;
  let dataSource = account.get() ? 'live' : 'demo';
  let tiers = null;
  let baseData = null;     // preview data (demo or live)
  let testData = null;     // simulated data while testing animations
  const cleanups = [];

  mount(page, html`
    <header class="page__head studio-head">
      <div>
        <span class="eyebrow">Create</span>
        <h1>HUD Studio</h1>
      </div>
      <div class="st-toolbar" role="toolbar" aria-label="Design actions">
        <label class="sr-only" for="st-name">Design name</label>
        <input class="input st-name" id="st-name" data-name maxlength="40">
        <select class="select st-presets" data-presets aria-label="Saved presets"></select>
        <button type="button" class="btn btn--primary" data-save>Save</button>
        <button type="button" class="btn" data-save-copy title="Save as a new preset">Save copy</button>
        <button type="button" class="btn btn--ghost btn--danger" data-delete title="Delete this preset">Delete</button>
      </div>
    </header>

    <p class="st-mobile-note muted">HUD Studio works best on a computer screen. You can still edit here, but dragging is easier with a mouse.</p>

    <div class="studio">
      <aside class="st-panel st-templates" aria-label="Template library">
        <h2 class="st-panel__title">Templates</h2>
        <div class="st-tpl-list" data-tpl-list></div>
      </aside>

      <section class="st-center" aria-label="Preview canvas">
        <div class="st-canvasbar">
          <div class="row">
            <button type="button" class="btn btn--icon btn--ghost" data-undo title="Undo (Ctrl+Z)" aria-label="Undo">${icon('undo')}</button>
            <button type="button" class="btn btn--icon btn--ghost" data-redo title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${icon('redo')}</button>
            <button type="button" class="btn btn--ghost" data-reset>Reset</button>
          </div>
          <div class="row">
            <label class="st-check"><input type="checkbox" data-snap checked> Snap</label>
            <select class="select st-mini" data-scene aria-label="Preview background">
              <option value="game">Gameplay-style</option><option value="dark">Dark</option><option value="light">Light</option><option value="checker">Transparent</option>
            </select>
            <select class="select st-mini" data-zoom aria-label="Zoom">
              <option value="fit">Fit</option><option value="0.5">50%</option><option value="0.75">75%</option><option value="1">100%</option>
            </select>
          </div>
        </div>
        <div class="st-stage-wrap" data-stage-wrap>
          <div class="st-stage" data-stage>
            <div class="st-scene st-scene--game" data-scene-el>
              <div class="st-safe" aria-hidden="true"></div>
              <div class="st-guide st-guide--v" data-guide-v hidden></div>
              <div class="st-guide st-guide--h" data-guide-h hidden></div>
              <div class="st-host" data-host></div>
            </div>
          </div>
        </div>
        <div class="st-under">
          <span class="muted small" data-pos></span>
          <span class="badge" data-data-badge></span>
        </div>
      </section>

      <aside class="st-panel st-inspector" aria-label="Properties">
        <div data-inspector></div>
      </aside>
    </div>
  `);

  const host = $('[data-host]', page);
  const overlay = createOverlay(host, TEMPLATES);
  const ovEl = overlay.element;
  ovEl.tabIndex = 0;
  ovEl.setAttribute('role', 'application');
  ovEl.setAttribute('aria-label', 'Overlay. Drag to move, or use arrow keys.');
  ovEl.classList.add('st-selected');
  cleanups.push(() => overlay.destroy());

  // ── data for the preview ─────────────────────────────────────────────────
  async function loadPreviewData() {
    tiers = await loadTiers();
    let d;
    if (dataSource === 'live' && account.get()) {
      try {
        d = await loadDashboard();
      } catch (err) {
        d = err?.lastKnown ?? null;
        if (!d) {
          toast.warning('Couldn\'t load your stats', 'Showing demo data in the preview instead.');
          dataSource = 'demo';
        }
      }
    }
    if (!d) d = demoDashboard();
    baseData = buildOverlayData(d, tiers);
    testData = null;
    overlay.clearEvents();
    overlay.update(baseData);
    updateDataBadge();
    drawInspector();
  }

  function updateDataBadge() {
    const b = $('[data-data-badge]', page);
    const isDemo = !baseData || baseData.demo;
    b.className = `badge ${testData ? 'badge--demo' : isDemo ? 'badge--demo' : 'badge--accent'}`;
    b.textContent = testData ? 'Simulated test data' : isDemo ? 'Preview: demo data' : 'Preview: your live stats';
  }

  // ── config changes, history & autosave ──────────────────────────────────
  function apply({ commit = false, inspector = false } = {}) {
    cfg = sanitizeConfig(cfg, TEMPLATES);
    overlay.setConfig(cfg);
    if (commit) pushHistory();
    if (inspector) drawInspector();
    updatePos();
    presets.saveDraft(cfg, presetId);
  }

  function pushHistory() {
    const snapStr = JSON.stringify(cfg);
    if (snapStr === historyStack[hIndex]) return;
    historyStack = historyStack.slice(0, hIndex + 1);
    historyStack.push(snapStr);
    if (historyStack.length > HISTORY_MAX) historyStack.shift();
    hIndex = historyStack.length - 1;
    updateUndoButtons();
  }
  function stepHistory(dir) {
    const i = hIndex + dir;
    if (i < 0 || i >= historyStack.length) return;
    hIndex = i;
    cfg = JSON.parse(historyStack[hIndex]);
    apply({ inspector: true });
    drawTemplates();
    updateUndoButtons();
  }
  function updateUndoButtons() {
    $('[data-undo]', page).disabled = hIndex === 0;
    $('[data-redo]', page).disabled = hIndex >= historyStack.length - 1;
  }

  function updatePos() {
    $('[data-pos]', page).textContent = `X ${cfg.x} · Y ${cfg.y} · ${Math.round(cfg.scale * 100)}% · OBS source size 1920 × 1080`;
    $('[data-name]', page).value = cfg.name;
  }

  // ── canvas zoom ─────────────────────────────────────────────────────────
  const stageWrap = $('[data-stage-wrap]', page);
  const stage = $('[data-stage]', page);
  const sceneEl = $('[data-scene-el]', page);
  let z = 0.5;
  function layoutStage() {
    const avail = stageWrap.clientWidth - 2;
    z = zoom === 'fit' ? Math.max(0.15, avail / CANVAS.w) : Number(zoom);
    stage.style.width = `${CANVAS.w * z}px`;
    stage.style.height = `${CANVAS.h * z}px`;
    sceneEl.style.transform = `scale(${z})`;
  }
  const ro = new ResizeObserver(layoutStage);
  ro.observe(stageWrap);
  cleanups.push(() => ro.disconnect());

  // ── dragging with snapping & guides ─────────────────────────────────────
  const guideV = $('[data-guide-v]', page);
  const guideH = $('[data-guide-h]', page);
  function size() {
    const r = ovEl.getBoundingClientRect();
    return { w: r.width / z, h: r.height / z };
  }
  function snapPos(x, y) {
    const { w, h } = size();
    let gx = null, gy = null;
    if (snap) {
      x = Math.round(x / SNAP_GRID) * SNAP_GRID;
      y = Math.round(y / SNAP_GRID) * SNAP_GRID;
      const xs = [[0, 0], [MARGIN, MARGIN], [CANVAS.w / 2 - w / 2, CANVAS.w / 2], [CANVAS.w - w - MARGIN, CANVAS.w - MARGIN], [CANVAS.w - w, CANVAS.w]];
      const ys = [[0, 0], [MARGIN, MARGIN], [CANVAS.h / 2 - h / 2, CANVAS.h / 2], [CANVAS.h - h - MARGIN, CANVAS.h - MARGIN], [CANVAS.h - h, CANVAS.h]];
      for (const [pos, line] of xs) if (Math.abs(x - pos) <= SNAP_DIST) { x = pos; gx = line; break; }
      for (const [pos, line] of ys) if (Math.abs(y - pos) <= SNAP_DIST) { y = pos; gy = line; break; }
    }
    showGuides(gx, gy);
    return { x: Math.round(x), y: Math.round(y) };
  }
  function showGuides(gx, gy) {
    guideV.hidden = gx === null;
    guideH.hidden = gy === null;
    if (gx !== null) guideV.style.left = `${gx}px`;
    if (gy !== null) guideH.style.top = `${gy}px`;
  }

  let drag = null;
  ovEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    ovEl.focus({ preventScroll: true });
    ovEl.setPointerCapture(e.pointerId);
    drag = { sx: e.clientX, sy: e.clientY, x: cfg.x, y: cfg.y };
    ovEl.classList.add('is-dragging');
  });
  ovEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = snapPos(drag.x + (e.clientX - drag.sx) / z, drag.y + (e.clientY - drag.sy) / z);
    cfg.x = p.x;
    cfg.y = p.y;
    overlay.setConfig(cfg);
    updatePos();
  });
  const endDrag = () => {
    if (!drag) return;
    drag = null;
    ovEl.classList.remove('is-dragging');
    showGuides(null, null);
    apply({ commit: true });
    syncLayoutInputs();
  };
  ovEl.addEventListener('pointerup', endDrag);
  ovEl.addEventListener('pointercancel', endDrag);
  ovEl.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    if (!moves[e.key]) return;
    e.preventDefault();
    cfg.x += moves[e.key][0];
    cfg.y += moves[e.key][1];
    apply({ commit: true });
    syncLayoutInputs();
  });

  function align(where) {
    const { w, h } = size();
    if (where === 'left') cfg.x = MARGIN;
    if (where === 'center') cfg.x = Math.round(CANVAS.w / 2 - w / 2);
    if (where === 'right') cfg.x = Math.round(CANVAS.w - w - MARGIN);
    if (where === 'top') cfg.y = MARGIN;
    if (where === 'middle') cfg.y = Math.round(CANVAS.h / 2 - h / 2);
    if (where === 'bottom') cfg.y = Math.round(CANVAS.h - h - MARGIN);
    apply({ commit: true });
    syncLayoutInputs();
  }

  // ── template library ────────────────────────────────────────────────────
  const thumbs = [];
  function drawTemplates() {
    const list = $('[data-tpl-list]', page);
    if (!list.childElementCount) {
      mount(list, html`${Object.entries(TEMPLATES).map(([id, t]) => html`
        <button type="button" class="st-tpl" data-template="${id}" aria-pressed="false">
          <span class="st-tpl__thumb" data-thumb="${id}" aria-hidden="true"></span>
          <span class="st-tpl__name">${t.name}</span>
          <span class="st-tpl__blurb">${t.blurb}</span>
        </button>`)}`);
      // Live mini previews (demo data, no animation).
      const demo = buildOverlayData(demoDashboard(), tiers);
      for (const [id, t] of Object.entries(TEMPLATES)) {
        const holder = list.querySelector(`[data-thumb="${id}"]`);
        const mini = createOverlay(holder, TEMPLATES);
        const c = defaultConfig(id, TEMPLATES);
        c.x = 0; c.y = 0; c.scale = 1;
        c.style.animSpeed = 0;
        mini.setConfig(c);
        mini.update(demo);
        // Shrink to fit the thumbnail box (both width and height), then centre it.
        requestAnimationFrame(() => {
          const r = mini.element.getBoundingClientRect();
          const boxW = holder.clientWidth - 12, boxH = holder.clientHeight - 12;
          c.scale = Math.min(1, boxW / r.width, boxH / r.height);
          c.x = Math.round((holder.clientWidth - r.width * c.scale) / 2);
          c.y = Math.round((holder.clientHeight - r.height * c.scale) / 2);
          mini.setConfig(c); // thumbnails may go below the editor's 40% minimum size
        });
        thumbs.push(mini);
      }
    }
    $$('[data-template]', page).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.template === cfg.template)));
  }
  cleanups.push(() => thumbs.forEach((t) => t.destroy()));

  function switchTemplate(id) {
    if (id === cfg.template) return;
    const keep = cfg.style;
    const next = defaultConfig(id, TEMPLATES);
    // Keep your colours, font and animation speed; take the new template's layout.
    for (const k of ['bg', 'bgOpacity', 'accent', 'text', 'font', 'animSpeed']) next.style[k] = keep[k];
    // Keep a custom name; a default name ("Dossier") follows the template.
    if (cfg.name !== TEMPLATES[cfg.template].name) next.name = cfg.name;
    cfg = next;
    apply({ commit: true, inspector: true });
    drawTemplates();
  }

  // ── inspector ───────────────────────────────────────────────────────────
  const get = (path) => path.split('.').reduce((o, k) => o?.[k], cfg);
  const set = (path, v) => {
    const keys = path.split('.');
    const last = keys.pop();
    keys.reduce((o, k) => o[k], cfg)[last] = v;
  };
  const limitOf = (path) => LIMITS[path.split('.').pop()];

  function field(f) {
    const id = `st-${f.k.replace('.', '-')}`;
    const v = get(f.k);
    if (f.type === 'color') {
      return html`<label class="st-field st-field--color" for="${id}"><span>${f.label}</span><input type="color" id="${id}" data-k="${f.k}" value="${v}"></label>`;
    }
    if (f.type === 'select') {
      return html`<label class="st-field" for="${id}"><span>${f.label}</span>
        <select class="select st-mini" id="${id}" data-k="${f.k}" data-num="${typeof v === 'number' ? '1' : ''}">
          ${f.options.map(([ov, ol]) => html`<option value="${ov}" ${String(ov) === String(v) ? html`selected` : ''}>${ol}</option>`)}
        </select></label>`;
    }
    const [min, max] = f.min !== undefined ? [f.min, f.max] : limitOf(f.k);
    return html`<label class="st-field st-field--range" for="${id}">
      <span>${f.label}<output data-out="${f.k}">${f.fmt ? f.fmt(v) : v}</output></span>
      <input type="range" id="${id}" data-k="${f.k}" data-num="1" min="${min}" max="${max}" step="${f.step}" value="${v}"></label>`;
  }

  function drawInspector() {
    const t = TEMPLATES[cfg.template];
    mount($('[data-inspector]', page), html`
      <section class="st-sec">
        <h2 class="st-panel__title">Position &amp; size</h2>
        <div class="st-align" role="group" aria-label="Align on the 1920×1080 canvas">
          ${[['left', '⇤'], ['center', '↔'], ['right', '⇥'], ['top', '⤒'], ['middle', '↕'], ['bottom', '⤓']].map(([a, s]) => html`
            <button type="button" class="btn btn--icon btn--ghost" data-align="${a}" title="Align ${a}" aria-label="Align ${a}">${s}</button>`)}
        </div>
        <div class="st-xy">
          <label class="st-field"><span>X</span><input class="input st-mini" type="number" data-k="x" data-num="1" value="${cfg.x}"></label>
          <label class="st-field"><span>Y</span><input class="input st-mini" type="number" data-k="y" data-num="1" value="${cfg.y}"></label>
        </div>
        ${field({ k: 'scale', type: 'range', label: 'Overlay size', step: 0.05, fmt: pctFmt })}
        ${t.resizable ? field({ k: 'width', type: 'range', label: 'Width', step: 10, fmt: pxFmt }) : ''}
      </section>

      ${SECTIONS.map((s) => html`
        <section class="st-sec"><h2 class="st-panel__title">${s.title}</h2>${s.fields.map(field)}</section>`)}

      <section class="st-sec">
        <h2 class="st-panel__title">Statistics</h2>
        <p class="muted small">Tick to show, use the arrows to reorder.</p>
        <ol class="st-stats">
          ${cfg.stats.map((s, i) => html`
            <li class="st-stat">
              <label><input type="checkbox" data-stat="${s.key}" ${s.on ? html`checked` : ''}> ${STATS[s.key] ?? s.key}</label>
              <span class="st-stat__move">
                <button type="button" class="btn btn--icon btn--ghost" data-move="${i}" data-dir="-1" aria-label="Move ${STATS[s.key]} up" ${i === 0 ? html`disabled` : ''}>▲</button>
                <button type="button" class="btn btn--icon btn--ghost" data-move="${i}" data-dir="1" aria-label="Move ${STATS[s.key]} down" ${i === cfg.stats.length - 1 ? html`disabled` : ''}>▼</button>
              </span>
            </li>`)}
        </ol>
      </section>

      <section class="st-sec">
        <h2 class="st-panel__title">Animation</h2>
        ${field({ k: 'style.animSpeed', type: 'range', label: 'Animation speed', step: 0.25, fmt: (v) => (v === 0 ? 'Off' : `${v}×`) })}
        <p class="muted small">Test how events look. Tests use <strong>simulated data</strong> and never change your real stats.</p>
        <div class="st-tests">
          ${TESTS.map(([id, label]) => html`<button type="button" class="btn" data-test="${id}">${label}</button>`)}
        </div>
        <button type="button" class="btn btn--ghost" data-test-reset ${testData ? '' : html`disabled`}>Reset test data</button>
      </section>

      <section class="st-sec">
        <h2 class="st-panel__title">Preview data</h2>
        <div class="seg" role="radiogroup" aria-label="Preview data">
          <label><input type="radio" name="st-data" value="demo" ${dataSource === 'demo' ? html`checked` : ''}><span>Demo</span></label>
          <label><input type="radio" name="st-data" value="live" ${dataSource === 'live' ? html`checked` : ''} ${account.get() ? '' : html`disabled`}><span>My stats</span></label>
        </div>
        ${account.get() ? '' : html`<p class="muted small"><a class="link" href="/settings#account">Connect your account</a> to preview with your own stats.</p>`}
      </section>

      <section class="st-sec" id="obs">
        <h2 class="st-panel__title">Use in OBS</h2>
        ${obsSection()}
      </section>
    `);
  }

  function obsSection() {
    if (!account.get()) {
      return html`<p class="muted small"><a class="link" href="/settings#account">Connect your VALORANT account</a> first. The overlay shows that account's live stats.</p>`;
    }
    if (!presetId) {
      return html`<p class="muted small">Save this design as a preset first. Each saved preset can have its own OBS link.</p>
        <button type="button" class="btn btn--primary" data-save>Save preset</button>`;
    }
    const rec = links.get(presetId);
    if (!rec) {
      return html`<p class="muted small">Create a private browser-source link for this preset. It shows your live stats and keeps working when this website is closed.</p>
        <button type="button" class="btn btn--primary" data-link-create>Create OBS link</button>`;
    }
    return html`
      <div class="st-link">
        <input class="input st-mini st-link__url" readonly value="${links.url(rec)}" aria-label="OBS browser source URL" data-link-url>
        <button type="button" class="btn btn--primary" data-link-copy>Copy</button>
      </div>
      <p class="muted small">In OBS: <strong>Sources → + → Browser</strong>, paste the link, set <strong>Width 1920</strong> and <strong>Height 1080</strong>. Changes you save here appear in OBS within about 30 seconds.</p>
      <p class="muted small">Treat this link like a password. If it leaks, regenerate it.</p>
      <div class="row">
        <a class="btn" href="${links.url(rec)}?bg=1" target="_blank" rel="noopener">Preview</a>
        <button type="button" class="btn" data-link-regen>Regenerate</button>
        <button type="button" class="btn btn--danger" data-link-revoke>Revoke</button>
      </div>`;
  }

  async function linkAction(kind) {
    try {
      if (kind === 'create') {
        await links.create(presetId, cfg);
        toast.success('OBS link created', 'Copy it into an OBS Browser source.');
      } else if (kind === 'copy') {
        const url = links.url(links.get(presetId));
        try { await navigator.clipboard.writeText(url); } catch { $('[data-link-url]', page)?.select(); document.execCommand?.('copy'); }
        toast.success('Link copied', 'Paste it into OBS → Browser source → URL.');
        return;
      } else if (kind === 'regen') {
        if (!confirm('Create a new link? The current link stops working immediately, so you\'ll need to paste the new one into OBS.')) return;
        await links.regenerate(presetId);
        toast.success('New link created', 'The old link no longer works. Update it in OBS.');
      } else if (kind === 'revoke') {
        if (!confirm('Revoke this link? It stops working immediately and the overlay disappears from OBS.')) return;
        await links.revoke(presetId);
        toast.info('Link revoked');
      }
      drawInspector();
      page.querySelector('#obs')?.scrollIntoView({ block: 'nearest' });
    } catch (err) {
      const d = describeError(err.code);
      // Our friendly message for known errors; the server's own text only for unknown ones.
      toast.error(d.title, d === describeError('unknown') ? err.message || d.message : d.message);
    }
  }

  function syncLayoutInputs() {
    const xIn = $('[data-k="x"]', page);
    const yIn = $('[data-k="y"]', page);
    if (xIn) xIn.value = cfg.x;
    if (yIn) yIn.value = cfg.y;
  }

  // ── presets toolbar ─────────────────────────────────────────────────────
  function drawPresets() {
    const list = presets.list(TEMPLATES);
    mount($('[data-presets]', page), html`
      <option value="">${presetId ? 'Unsaved design' : 'Unsaved design (current)'}</option>
      ${list.map((p) => html`<option value="${p.id}" ${p.id === presetId ? html`selected` : ''}>${p.config.name} · ${TEMPLATES[p.config.template].name}</option>`)}
    `);
    $('[data-delete]', page).disabled = !presetId;
  }

  async function savePreset(asCopy) {
    try {
      const p = presets.save(cfg, TEMPLATES, asCopy ? null : presetId);
      presetId = p.id;
      presets.saveDraft(cfg, presetId);
      drawPresets();
      drawInspector();
      toast.success(asCopy ? 'Saved as a new preset' : 'Preset saved', `"${p.config.name}" is saved in this browser.`);
      // If this preset has an OBS link, push the new design to it.
      if (!asCopy && links.get(presetId)) {
        await links.update(presetId, p.config);
        toast.info('OBS overlay updated', 'OBS shows the new design within about 30 seconds.');
      }
    } catch (err) {
      const d = describeError(err.code);
      toast.error('Couldn\'t save', err.message || d.message);
    }
  }

  // ── events ──────────────────────────────────────────────────────────────
  page.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-name]')) { cfg.name = t.value; presets.saveDraft(cfg, presetId); return; }
    if (!t.dataset.k) return;
    const v = t.dataset.num ? Number(t.value) : t.value;
    if (t.dataset.num && !Number.isFinite(v)) return;
    set(t.dataset.k, v);
    cfg = sanitizeConfig(cfg, TEMPLATES);
    overlay.setConfig(cfg);
    updatePos();
    const out = page.querySelector(`[data-out="${t.dataset.k}"]`);
    if (out) {
      const f = [...SECTIONS.flatMap((s) => s.fields), { k: 'scale', fmt: pctFmt }, { k: 'width', fmt: pxFmt }, { k: 'style.animSpeed', fmt: (x) => (x === 0 ? 'Off' : `${x}×`) }].find((x) => x.k === t.dataset.k);
      out.textContent = f?.fmt ? f.fmt(get(t.dataset.k)) : get(t.dataset.k);
    }
  });

  page.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-name]')) { cfg.name = t.value.trim() || TEMPLATES[cfg.template].name; apply({ commit: true }); drawPresets(); return; }
    if (t.dataset.k) { apply({ commit: true }); return; }
    if (t.dataset.stat) {
      cfg.stats.find((s) => s.key === t.dataset.stat).on = t.checked;
      apply({ commit: true });
      return;
    }
    if (t.matches('[data-snap]')) { snap = t.checked; return; }
    if (t.matches('[data-zoom]')) { zoom = t.value; layoutStage(); return; }
    if (t.matches('[data-scene]')) { scene = t.value; sceneEl.className = `st-scene st-scene--${scene}`; return; }
    if (t.name === 'st-data') { dataSource = t.value; loadPreviewData(); return; }
    if (t.matches('[data-presets]')) {
      if (!t.value) return;
      const p = presets.get(t.value, TEMPLATES);
      if (!p) return;
      cfg = p.config;
      presetId = p.id;
      apply({ commit: true, inspector: true });
      drawTemplates();
      drawPresets();
      toast.info('Preset loaded', p.config.name);
    }
  });

  page.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.template) return switchTemplate(b.dataset.template);
    if (b.dataset.align) return align(b.dataset.align);
    if (b.dataset.move !== undefined) {
      const i = Number(b.dataset.move);
      const j = i + Number(b.dataset.dir);
      [cfg.stats[i], cfg.stats[j]] = [cfg.stats[j], cfg.stats[i]];
      apply({ commit: true, inspector: true });
      return;
    }
    if (b.dataset.test) return runTest(b.dataset.test);
    if (b.matches('[data-test-reset]')) {
      testData = null;
      overlay.clearEvents();
      overlay.update(baseData);
      updateDataBadge();
      drawInspector();
      return;
    }
    if (b.matches('[data-undo]')) return stepHistory(-1);
    if (b.matches('[data-redo]')) return stepHistory(1);
    if (b.matches('[data-reset]')) {
      if (!confirm(`Reset "${TEMPLATES[cfg.template].name}" to its default design? You can undo this.`)) return;
      const name = cfg.name;
      cfg = defaultConfig(cfg.template, TEMPLATES);
      cfg.name = name;
      apply({ commit: true, inspector: true });
      return;
    }
    if (b.matches('[data-link-create]')) return linkAction('create');
    if (b.matches('[data-link-copy]')) return linkAction('copy');
    if (b.matches('[data-link-regen]')) return linkAction('regen');
    if (b.matches('[data-link-revoke]')) return linkAction('revoke');
    if (b.matches('[data-save]')) return savePreset(false);
    if (b.matches('[data-save-copy]')) return savePreset(true);
    if (b.matches('[data-delete]') && presetId) {
      const hasLink = Boolean(links.get(presetId));
      if (!confirm(`Delete the preset "${cfg.name}"?${hasLink ? ' Its OBS link will be revoked and stop working.' : ''} The design stays open in the editor.`)) return;
      if (hasLink) {
        links.revoke(presetId).catch((err) => toast.error('Couldn\'t revoke the OBS link', err.message));
      }
      presets.remove(presetId, TEMPLATES);
      presetId = null;
      presets.saveDraft(cfg, presetId);
      drawPresets();
      drawInspector();
      toast.info('Preset deleted');
    }
  });

  const onKey = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (e.target.matches?.('input[type="text"], input:not([type]), textarea')) return; // let text fields undo themselves
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); stepHistory(-1); }
    else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); stepHistory(1); }
    else if (k === 's') { e.preventDefault(); savePreset(false); }
  };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));

  // ── test animations (simulated, clearly labelled) ───────────────────────
  function runTest(kind) {
    const prev = testData ?? baseData;
    const d = structuredClone(prev);
    const setTier = (t) => {
      d.tier = Math.min(27, Math.max(3, t));
      d.tierName = tierName(d.tier);
      d.icon = tiers?.get(d.tier)?.largeIcon ?? null;
      d.nextTierName = d.tier < 24 ? tierName(d.tier + 1) : null;
    };
    const addRR = (n) => {
      let rr = (d.rr ?? 50) + n;
      if (rr >= 100 && d.tier < 24) { setTier(d.tier + 1); rr -= 100; }
      else if (rr < 0 && d.tier > 3) { setTier(d.tier - 1); rr += 100; }
      d.rr = Math.max(0, rr);
      d.lastChange = n;
    };
    const sess = () => (d.session ??= { wins: 0, losses: 0, draws: 0, games: 0, rr: 0, rrPartial: false, kd: d.kd, hs: d.hs, topAgent: 'Jett' });
    const events = [];
    const tierBefore = d.tier;
    if (kind === 'win' || kind === 'loss') {
      const win = kind === 'win';
      const n = win ? 21 : -16;
      addRR(n);
      const s = sess();
      s.games++; s[win ? 'wins' : 'losses']++; s.rr = (s.rr ?? 0) + n;
      if (win) d.wins = (d.wins ?? 0) + 1; else d.losses = (d.losses ?? 0) + 1;
      d.recent = [...d.recent.slice(-9), { result: kind, rr: n }];
      d.lastGame = { ...(d.lastGame ?? { agent: 'Jett', map: 'Bind', k: 20, d: 14, a: 4 }), result: kind, rr: n, score: win ? '13–9' : '9–13' };
      events.push({ type: 'match', result: kind, rrChange: n });
      if (d.tier > tierBefore) events.push({ type: 'promotion', toName: d.tierName });
      if (d.tier < tierBefore) events.push({ type: 'demotion', toName: d.tierName });
    } else if (kind === 'promotion' || kind === 'demotion') {
      setTier(d.tier + (kind === 'promotion' ? 1 : -1));
      d.rr = kind === 'promotion' ? 10 : 80;
      events.push({ type: kind, toName: d.tierName });
    } else if (kind === 'rrUp' || kind === 'rrDown') {
      const n = kind === 'rrUp' ? 6 : -6;
      addRR(n);
      events.push({ type: 'rr', delta: n });
    } else if (kind === 'session') {
      const s = sess();
      s.games++; s.wins++;
      events.push({ type: 'session' });
    } else if (kind === 'leaderboard') {
      const from = d.leaderboardRank ?? 120;
      d.leaderboardRank = Math.max(1, from - 7);
      events.push({ type: 'leaderboard', from, to: d.leaderboardRank });
    }
    d.progress = d.tier >= 3 && d.tier < 24 && Number.isFinite(d.rr) ? Math.min(100, d.rr) / 100 : null;
    const first = !testData;
    testData = d;
    overlay.update(d, events);
    updateDataBadge();
    if (first) drawInspector(); // enables "Reset test data"
  }

  // ── start ───────────────────────────────────────────────────────────────
  overlay.setConfig(cfg);
  layoutStage();
  drawPresets();
  updateUndoButtons();
  updatePos();
  drawInspector();
  await loadPreviewData();
  drawTemplates();

  return () => cleanups.forEach((fn) => fn());
}
