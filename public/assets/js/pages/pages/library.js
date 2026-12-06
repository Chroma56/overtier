import { renderSoon } from './_soon.js';

export function render(page) {
  renderSoon(page, {
    eyebrow: 'Create',
    title: 'Overlay Library',
    intro: 'Browse every template and your saved overlays. Preview, duplicate and customise any of them.',
    phase: 9,
    skeleton: 'grid',
    points: [
      'Gallery of all ten original templates',
      'Live previews with demo data',
      'Duplicate a template into your own preset',
      'Manage, rename and delete saved overlays',
    ],
  });
}
