// Twitch chat commands (Phase 8).
//
//   GET    /api/commands/link?puuid=          your bot link settings (templates) or null
//   POST   /api/commands/link                 create (or replace) → { id, token }  (token shown once)
//   PUT    /api/commands/link/:id             save templates
//   POST   /api/commands/link/:id/regenerate  new private URL; the old one stops working
//   DELETE /api/commands/link/:id             revoke
//   GET    /api/cmd/:token/:command           ← what Nightbot / StreamElements / Streamer.bot fetch
//
// The bot endpoint ALWAYS answers 200 with one short line of plain text (bots show raw
// error codes otherwise). Only a hash of the URL token is stored.

import { json, apiError, readJson, tooManyRequests } from '../lib/http.js';
import { randomToken, sha256Hex } from '../lib/crypto.js';
import { resolveOwner } from './auth.js';
import { getDashboardData, UUID, REGION_IDS, PLATFORM_IDS } from './player.js';
import { findActive, syncAndSummarise } from './sessions.js';
import { COMMAND_IDS, COMMANDS, sanitizeTemplates, buildCommandValues, renderReply } from '../../../public/assets/js/shared/commands.js';

const noDb = () => apiError('db_not_configured', 'Chat commands need the database. See the setup guide.', 503);
const sameOrigin = (request, url) => { const o = request.headers.get('Origin'); return !o || o === url.origin; };

async function guard(request, env, url, write) {
  if (!env.DB) return { error: noDb() };
  if (write && !sameOrigin(request, url)) return { error: apiError('forbidden', 'Cross-site request blocked.', 403) };
  if (tooManyRequests(request, 30, 'commands')) return { error: apiError('rate_limited', 'Too many requests. Please wait a minute.', 429) };
  const owner = await resolveOwner(request, env);
  if (!owner) return { error: apiError('forbidden', 'This browser has no owner key.', 403) };
  return { owner };
}

export async function handleGetLink(request, env, ctx, url) {
  const { owner, error } = await guard(request, env, url, false);
  if (error) return error;
  const puuid = url.searchParams.get('puuid') ?? '';
  if (!UUID.test(puuid)) return apiError('bad_input', 'Connect your VALORANT account first.', 400);
  const row = await env.DB.prepare('SELECT id, templates_json, updated_at FROM bot_links WHERE owner_key_hash = ? AND puuid = ?').bind(owner, puuid).first();
  return json({ link: row ? { id: row.id, templates: sanitizeTemplates(JSON.parse(row.templates_json)), updatedAt: row.updated_at } : null });
}

export async function handleCreateLink(request, env, ctx, url) {
  const { owner, error } = await guard(request, env, url, true);
  if (error) return error;
  const body = await readJson(request);
  const region = String(body?.region ?? '').toLowerCase();
  const platform = String(body?.platform ?? 'pc').toLowerCase();
  if (!UUID.test(body?.puuid ?? '') || !REGION_IDS.has(region) || !PLATFORM_IDS.has(platform)) return apiError('bad_input', 'Connect your VALORANT account first.', 400);
  const templates = sanitizeTemplates(body?.templates);
  const id = crypto.randomUUID();
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM bot_links WHERE owner_key_hash = ? AND puuid = ?').bind(owner, body.puuid), // one link per account
    env.DB.prepare('INSERT INTO bot_links (id, token_hash, owner_key_hash, puuid, region, platform, templates_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, await sha256Hex(token), owner, body.puuid, region, platform, JSON.stringify(templates)),
  ]);
  return json({ id, token, templates }, 201);
}

async function ownLink(env, owner, id) {
  return env.DB.prepare('SELECT id FROM bot_links WHERE id = ? AND owner_key_hash = ?').bind(id, owner).first();
}

export async function handleSaveLink(request, env, ctx, url, [id]) {
  const { owner, error } = await guard(request, env, url, true);
  if (error) return error;
  if (!(await ownLink(env, owner, id))) return apiError('link_not_found', 'Create your bot link first.', 404);
  const templates = sanitizeTemplates((await readJson(request))?.templates);
  await env.DB.prepare(`UPDATE bot_links SET templates_json = ?, updated_at = datetime('now') WHERE id = ?`).bind(JSON.stringify(templates), id).run();
  return json({ templates });
}

export async function handleRegenerateLink(request, env, ctx, url, [id]) {
  const { owner, error } = await guard(request, env, url, true);
  if (error) return error;
  if (!(await ownLink(env, owner, id))) return apiError('link_not_found', 'Create your bot link first.', 404);
  const token = randomToken();
  await env.DB.prepare(`UPDATE bot_links SET token_hash = ?, updated_at = datetime('now') WHERE id = ?`).bind(await sha256Hex(token), id).run();
  return json({ token });
}

export async function handleDeleteLink(request, env, ctx, url, [id]) {
  const { owner, error } = await guard(request, env, url, true);
  if (error) return error;
  if (!(await ownLink(env, owner, id))) return apiError('link_not_found', 'Link not found.', 404);
  await env.DB.prepare('DELETE FROM bot_links WHERE id = ?').bind(id).run();
  return json({ deleted: true });
}

/** The URL your chat bot fetches. Always 200 + one line of plain text. */
export async function handleBotCommand(request, env, ctx, url, [token, command]) {
  const text = (s) => new Response(s, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const cmd = command.toLowerCase();
  if (!COMMAND_IDS.includes(cmd)) return text(`Unknown command. Try: ${COMMAND_IDS.map((c) => `!${c}`).join(' ')}`);
  if (!env.DB) return text('Stats are not set up yet.');
  if (tooManyRequests(request, 120, 'bot')) return text('Too many requests, try again in a minute.');

  const row = await env.DB.prepare('SELECT owner_key_hash, puuid, region, platform, templates_json FROM bot_links WHERE token_hash = ?').bind(await sha256Hex(token)).first();
  if (!row) return text('This command link was revoked. Create a new one in Overtier.');
  const templates = sanitizeTemplates(JSON.parse(row.templates_json));
  if (!templates[cmd].enabled) return text(`!${cmd} is turned off.`);

  let data;
  try {
    data = await getDashboardData(env, ctx, { puuid: row.puuid, region: row.region, platform: row.platform });
  } catch {
    return text('Stats are temporarily unavailable. Try again in a minute.');
  }
  // Session commands use the streamer's live session (if one is running).
  let session = null;
  if (templates[cmd].text.includes('{session')) {
    const s = await findActive(env, row.owner_key_hash, row.puuid).catch(() => null);
    session = s ? await syncAndSummarise(env, s, data).catch(() => null) : null;
  }
  const values = buildCommandValues({ ...data, session });
  return text(renderReply(templates[cmd].text ?? COMMANDS[cmd].text, values));
}
