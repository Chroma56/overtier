import { renderSoon } from './_soon.js';

export function render(page) {
  renderSoon(page, {
    eyebrow: 'Overview',
    title: 'Dashboard',
    intro: 'Your connected account at a glance: rank, RR, peak, session results and recent matches.',
    phase: 2,
    skeleton: 'dashboard',
    points: [
      'Riot ID, current rank, RR and peak rank',
      'Competitive win rate, average K/D and headshot %',
      'Current session wins, losses and RR change',
      'Recent matches and most-played agents',
      'Rank progression graph from verified RR history',
    ],
  });
}
