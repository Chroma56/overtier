import { renderSoon } from './_soon.js';

export function render(page) {
  renderSoon(page, {
    eyebrow: 'Stream',
    title: 'Twitch Command Centre',
    intro: 'Create chat commands that answer with your live stats, then copy them into your chat bot.',
    phase: 8,
    skeleton: 'commands',
    points: [
      '!rank, !rr, !peak, !wl, !kd, !hs, !winrate, !lastgame, !session, !rankup',
      'Edit each response with placeholders like {rank} and {rr}',
      'Preview the reply before copying it',
      'Step-by-step setup for Nightbot, StreamElements and Streamer.bot',
    ],
  });
}
