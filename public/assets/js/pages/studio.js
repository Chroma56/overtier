import { renderSoon } from './_soon.js';

export function render(page) {
  renderSoon(page, {
    eyebrow: 'Create',
    title: 'HUD Studio',
    intro: 'A visual editor for your stream overlay: live canvas, properties panel, templates and one-click OBS links.',
    phase: 5,
    skeleton: 'studio',
    points: [
      'Ten original templates to start from',
      'Colours, fonts, borders, glow, spacing and size controls',
      'Drag-and-drop with snapping, zoom, undo and redo',
      'Show or hide each statistic individually',
      'Test animations with clearly labelled demo data',
      'Save presets and copy your OBS browser-source link',
    ],
  });
}
