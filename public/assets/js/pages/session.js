import { renderSoon } from './_soon.js';

export function render(page) {
  renderSoon(page, {
    eyebrow: 'Stream',
    title: 'Session Tracker',
    intro: 'Start a session when you go live. Completed competitive matches are added automatically.',
    phase: 7,
    skeleton: 'list',
    points: [
      'Start, end and reset sessions manually',
      'Wins, losses, draws and win rate',
      'Net RR change across promotions and demotions',
      'K/D and headshot % from combined totals, not averages of averages',
      'Best match, average combat score, most-played agent',
      'History of past sessions, kept when OBS or this site is closed',
    ],
  });
}
