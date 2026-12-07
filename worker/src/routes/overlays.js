// OBS overlay links.
//
//   POST   /api/overlays                    create a link        → { id, token, editKey, path }
//   PUT    /api/overlays/:id                update design/player (header X-Edit-Key)
//   POST   /api/overlays/:id/regenerate     new secret URL; old one stops working (X-Edit-Key)
//   DELETE /api/overlays/:id                revoke + delete (X-Edit-Key)
//   GET    /api/overlay-feed/:token         what OBS reads: { config, data }
//
// Security: the database stores only SHA-256 hashes of the URL token and edit key.
// The API key is never part of any URL. All SQL uses bound parameters.

import { json, apiError, readJson, tooManyRequests } from '../lib/http.js';
import { randomToken, sha256Hex, safeEqual, TOKEN_PATTERN } from '../lib/crypto.js';
import { TEMPLATES } from '../../../public/assets/js/overlay/templates.js';
import { sanitizeConfig } from '../../../public/assets/js/overlay/model.js';
import { getDashboardData, providerFailure, UUID, REGION_IDS, PLATFORM_IDS } from './player.js';
import { ProviderError } from '../providers/stats-provider.js';
import { findActive, syncAndSummarise } from './sessions.js';
import { resolveOwner } from './auth.js';

const noDb = () => apiError('db_not_configured', 'Overlay links need the database. See the setup guide, Step 5.', 503);

function cleanPlayer(p) {
  if (!p || !UUID.test(p.puuid ?? '')) return null;
  const region = String(p.region ?? '').toLowerCase();
  const platform = String(p.platform ?? 'pc').toLowerCase();
  if (!REGION_IDS.has(region) || !PLATFORM_IDS.has(platform)) return null;
  const consent = Date.parse(p.consentAt);
  if (!Number.isFinite(consent)) return null;
  return { puuid: p.puuid, region, platform, consentAt: new Date(consent).toISOString() };
}

/** Same-site check for requests that change data (blocks other websites from calling these). */
function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  return !origin || origin === url.origin;
}

async function authorise(env, request, id) {
  const key = request.headers.get('X-Edit-Key') ?? '';
  if (!TOKEN_PATTERN.test(key)) return { error: apiError('forbidden', 'This browser is not allowed to edit that overlay.', 403) };
  const row = await env.DB.prepare('SELECT id, edit_key_hash FROM overlays WHERE id = ?').bind(id).first();
  if (!row) return { error: apiError('overlay_not_found', 'That overlay link no longer exists.', 404) };
  if (!safeEqual(await sha256Hex(key), row.edit_key_hash)) return { error: apiError('forbidden', 'This browser is not allowed to edit that overlay.', 403) };
  return { row };
}

export async function handleCreate(request, env, ctx, url) {
  if (!env.DB) return noDb();
  if (!sameOrigin(request, url)) return apiError('forbidden', 'Cross-site request blocked.', 403);
  if (tooManyRequests(request, 10, 'overlay-write')) return apiError('rate_limited', 'Too many changes. Please wait a minute.', 429);

  const body = await readJson(request);
  const player = cleanPlayer(body?.player);
  if (!player) return apiError('bad_input', 'Connect your VALORANT account (with consent) before creating an OBS link.', 400);
  const config = sanitizeConfig(body?.config, TEMPLATES);

  const id = crypto.randomUUID();
  const token = randomToken();
  const editKey = randomToken();
  await env.DB.prepare(
    `INSERT INTO overlays (id, edit_key_hash, token_hash, puuid, region, platform, consent_at, name, template_id, config_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, await sha256Hex(editKey), await sha256Hex(token), player.puuid, player.region, player.platform,
    player.consentAt, config.name, config.template, JSON.stringify(config)).run();
  await linkOwner(env, request, id);

  return json({ id, token, editKey, path: `/overlay/${token}` }, 201);
}

export async function handleUpdate(request, env, ctx, url, [id]) {
  if (!env.DB) return noDb();
  if (!sameOrigin(request, url)) return apiError('forbidden', 'Cross-site request blocked.', 403);
  if (tooManyRequests(request, 30, 'overlay-write')) return apiError('rate_limited', 'Too many changes. Please wait a minute.', 429);
  const { error } = await authorise(env, request, id);
  if (error) return error;

  const body = await readJson(request);
  if (!body?.config) return apiError('bad_input', 'Missing overlay design.', 400);
  const config = sanitizeConfig(body.config, TEMPLATES);
  const player = body.player ? cleanPlayer(body.player) : null;
  if (body.player && !player) return apiError('bad_input', 'Invalid player details.', 400);

  if (player) {
    await env.DB.prepare(
      `UPDATE overlays SET name = ?, template_id = ?, config_json = ?, puuid = ?, region = ?, platform = ?, consent_at = ?, updated_at = datetime('now') WHERE id = ?`,
    ).bind(config.name, config.template, JSON.stringify(config), player.puuid, player.region, player.platform, player.consentAt, id).run();
  } else {
    await env.DB.prepare(`UPDATE overlays SET name = ?, template_id = ?, config_json = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(config.name, config.template, JSON.stringify(config), id).run();
  }
  await linkOwner(env, request, id);
  return json({ ok: true });
}

export async function handleRegenerate(request, env, ctx, url, [id]) {
  if (!env.DB) return noDb();
  if (!sameOrigin(request, url)) return apiError('forbidden', 'Cross-site request blocked.', 403);
  if (tooManyRequests(request, 10, 'overlay-write')) return apiError('rate_limited', 'Too many changes. Please wait a minute.', 429);
  const { error } = await authorise(env, request, id);
  if (error) return error;
  const token = randomToken();
  await env.DB.prepare(`UPDATE overlays SET token_hash = ?, updated_at = datetime('now') WHERE id = ?`).bind(await sha256Hex(token), id).run();
  return json({ token, path: `/overlay/${token}` });
}

export async function handleDelete(request, env, ctx, url, [id]) {
  if (!env.DB) return noDb();
  if (!sameOrigin(request, url)) return apiError('forbidden', 'Cross-site request blocked.', 403);
  const { error } = await authorise(env, request, id);
  if (error) return error;
  await env.DB.prepare('DELETE FROM overlays WHERE id = ?').bind(id).run();
  return json({ deleted: true });
}

/** Remember which browser (session owner) an overlay belongs to, so it can show that streamer's session. */
async function linkOwner(env, request, overlayId) {
  const owner = await resolveOwner(request, env).catch(() => null);
  if (!owner) return;
  await env.DB.prepare('INSERT INTO overlay_owners (overlay_id, owner_key_hash) VALUES (?, ?) ON CONFLICT(overlay_id) DO UPDATE SET owner_key_hash = excluded.owner_key_hash')
    .bind(overlayId, owner).run().catch(() => {}); // table missing (old database) → sessions just don't show
}

async function sessionFor(env, row, data) {
  const o = await env.DB.prepare('SELECT owner_key_hash FROM overlay_owners WHERE overlay_id = ?').bind(row.id).first();
  if (!o) return null;
  const s = await findActive(env, o.owner_key_hash, row.puuid);
  return s ? syncAndSummarise(env, s, data) : null;
}

/** What the OBS page polls. Public, but only works with the secret token. */
export async function handleFeed(request, env, ctx, url, [token]) {
  if (!env.DB) return noDb();
  if (tooManyRequests(request, 240, 'overlay-feed')) return apiError('rate_limited', 'Too many requests.', 429);

  const row = await env.DB.prepare(
    'SELECT id, puuid, region, platform, config_json, updated_at, last_seen_at FROM overlays WHERE token_hash = ? AND revoked_at IS NULL',
  ).bind(await sha256Hex(token)).first();
  if (!row) return apiError('overlay_not_found', 'This overlay link was revoked or does not exist.', 404);

  // Note when OBS last used this link (at most every 10 minutes, to save writes).
  // SQLite datetime('now') looks like "2026-12-07 12:00:00" (UTC).
  const lastSeen = row.last_seen_at ? Date.parse(`${row.last_seen_at.replace(' ', 'T')}Z`) : 0;
  if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 600000) {
    ctx.waitUntil(env.DB.prepare(`UPDATE overlays SET last_seen_at = datetime('now') WHERE id = ?`).bind(row.id).run());
  }

  const config = sanitizeConfig(JSON.parse(row.config_json), TEMPLATES);
  try {
    const data = await getDashboardData(env, ctx, { puuid: row.puuid, region: row.region, platform: row.platform });
    // Attach the streamer's live session (if one is running). A copy: the cached data stays shared.
    const session = await sessionFor(env, row, data).catch(() => null);
    return json({ config, data: { ...data, session }, updatedAt: row.updated_at });
  } catch (err) {
    if (err instanceof ProviderError) {
      // Still send the design so the overlay can keep showing its last stats.
      return json({ config, data: null, updatedAt: row.updated_at, error: { code: err.code, retryAfter: err.retryAfter } }, 200);
    }
    return providerFailure(err, ctx);
  }
}
