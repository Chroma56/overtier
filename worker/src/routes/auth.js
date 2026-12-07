// Sign in with Twitch (Phase 8).
//
//   GET  /api/auth/twitch/login     → redirect to Twitch (with a one-time `state` in a cookie)
//   GET  /api/auth/twitch/callback  → check state, exchange code, read the Twitch user,
//                                     REVOKE the Twitch token, start an Overtier session cookie
//   GET  /api/auth/me               → { user } or { user: null }
//   POST /api/auth/adopt            → link this browser's data to your account (X-Owner-Key)
//   POST /api/auth/logout
//   POST /api/auth/delete           → delete your account and all data tied to it
//
// Privacy & security:
//  • Twitch's own login page is used; Overtier never sees your Twitch password.
//  • Scope "openid" only (identify you). The Twitch token is revoked immediately after we
//    read your name, so Overtier holds no ongoing access to your Twitch account.
//  • Our session cookie is random, HttpOnly, Secure, SameSite=Lax; only its hash is stored.

import { json, apiError, fetchWithTimeout } from '../lib/http.js';
import { randomToken, sha256Hex, safeEqual, TOKEN_PATTERN } from '../lib/crypto.js';

const SESSION_DAYS = 30;
const COOKIE = 'ot_session';
const STATE_COOKIE = 'ot_oauth_state';

const redirectUri = (url) => `${url.origin}/api/auth/twitch/callback`;
const configured = (env) => Boolean(env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET && env.DB);

function cookie(name, value, maxAge, path = '/') {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
function readCookie(request, name) {
  const m = (request.headers.get('Cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : null;
}
const redirect = (location, cookies = []) => {
  const h = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers: h });
};
const sameOrigin = (request, url) => { const o = request.headers.get('Origin'); return !o || o === url.origin; };

// ── who is calling? ───────────────────────────────────────────────────────
export async function currentUser(request, env) {
  if (!env.DB) return null;
  const token = readCookie(request, COOKIE);
  if (!token || !TOKEN_PATTERN.test(token)) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.twitch_login, u.display_name, o.owner_key_hash, o.avatar_url FROM auth_sessions s
     JOIN users u ON u.id = s.user_id LEFT JOIN user_owners o ON o.user_id = u.id
     WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.deleted_at IS NULL`,
  ).bind(await sha256Hex(token)).first().catch(() => null);
  return row ?? null;
}

/**
 * The owner identity for sessions, overlays and bot links:
 * signed in → your account's owner key; otherwise → this browser's key (X-Owner-Key).
 */
export async function resolveOwner(request, env) {
  const key = request.headers.get('X-Owner-Key') ?? '';
  const browser = TOKEN_PATTERN.test(key) ? await sha256Hex(key) : null;
  const user = await currentUser(request, env);
  if (user) {
    if (user.owner_key_hash) return user.owner_key_hash;
    if (browser) {
      // First time: this browser's key becomes the account's key (keeps existing data).
      await env.DB.prepare('INSERT INTO user_owners (user_id, owner_key_hash) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET owner_key_hash = COALESCE(user_owners.owner_key_hash, excluded.owner_key_hash)')
        .bind(user.id, browser).run();
      return browser;
    }
  }
  return browser;
}

// ── handlers ──────────────────────────────────────────────────────────────
export async function handleLogin(request, env, ctx, url) {
  if (!configured(env)) return redirect('/settings?auth=not_configured#twitch');
  const state = randomToken();
  const q = new URLSearchParams({
    client_id: env.TWITCH_CLIENT_ID,
    redirect_uri: redirectUri(url),
    response_type: 'code',
    scope: 'openid',
    state,
  });
  return redirect(`https://id.twitch.tv/oauth2/authorize?${q}`, [cookie(STATE_COOKIE, state, 600, '/api/auth')]);
}

export async function handleCallback(request, env, ctx, url) {
  const fail = (reason) => redirect(`/settings?auth=${reason}#twitch`, [cookie(STATE_COOKIE, '', 0, '/api/auth')]);
  if (!configured(env)) return fail('not_configured');
  if (url.searchParams.get('error')) return fail('cancelled'); // user pressed "Cancel" on Twitch

  // CSRF protection: the state Twitch returns must match the one we set in this browser.
  const state = url.searchParams.get('state') ?? '';
  const expected = readCookie(request, STATE_COOKIE) ?? '';
  if (!TOKEN_PATTERN.test(state) || !safeEqual(state, expected)) return fail('state_mismatch');
  const code = url.searchParams.get('code') ?? '';
  if (!code || code.length > 200) return fail('failed');

  let accessToken = null;
  try {
    const tokenRes = await fetchWithTimeout('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.TWITCH_CLIENT_ID, client_secret: env.TWITCH_CLIENT_SECRET,
        code, grant_type: 'authorization_code', redirect_uri: redirectUri(url),
      }),
    });
    if (!tokenRes.ok) return fail('failed');
    accessToken = (await tokenRes.json()).access_token;
    if (!accessToken) return fail('failed');

    // Who is this? (validate endpoint + Get Users; no extra scopes needed)
    const v = await fetchWithTimeout('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${accessToken}` } });
    if (!v.ok) return fail('failed');
    const valid = await v.json();
    if (valid.client_id !== env.TWITCH_CLIENT_ID || !valid.user_id) return fail('failed');
    const u = await fetchWithTimeout(`https://api.twitch.tv/helix/users?id=${encodeURIComponent(valid.user_id)}`, {
      headers: { Authorization: `Bearer ${accessToken}`, 'Client-Id': env.TWITCH_CLIENT_ID },
    });
    const tw = u.ok ? (await u.json()).data?.[0] : null;
    const twitchId = String(valid.user_id);
    const login = String(tw?.login ?? valid.login ?? '').slice(0, 40);
    const display = String(tw?.display_name ?? login).slice(0, 40);
    const avatar = typeof tw?.profile_image_url === 'string' && tw.profile_image_url.startsWith('https://') ? tw.profile_image_url : null;

    // Create or update the Overtier user.
    await env.DB.prepare(
      `INSERT INTO users (id, twitch_id, twitch_login, display_name) VALUES (?, ?, ?, ?)
       ON CONFLICT(twitch_id) DO UPDATE SET twitch_login = excluded.twitch_login, display_name = excluded.display_name, deleted_at = NULL`,
    ).bind(crypto.randomUUID(), twitchId, login, display).run();
    const user = await env.DB.prepare('SELECT id FROM users WHERE twitch_id = ?').bind(twitchId).first();
    await env.DB.prepare('INSERT INTO user_owners (user_id, avatar_url) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET avatar_url = excluded.avatar_url')
      .bind(user.id, avatar).run();

    const session = randomToken();
    await env.DB.prepare(`INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', ?))`)
      .bind(await sha256Hex(session), user.id, `+${SESSION_DAYS} days`).run();

    return redirect('/settings?auth=signed_in#twitch', [
      cookie(COOKIE, session, SESSION_DAYS * 86400),
      cookie(STATE_COOKIE, '', 0, '/api/auth'),
    ]);
  } catch (err) {
    console.error('Twitch sign-in failed:', err?.message ?? String(err));
    return fail('failed');
  } finally {
    // We don't keep Twitch tokens: revoke it now (Twitch docs: POST /oauth2/revoke).
    if (accessToken) {
      ctx.waitUntil(fetchWithTimeout('https://id.twitch.tv/oauth2/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: env.TWITCH_CLIENT_ID, token: accessToken }),
      }).catch(() => {}));
    }
  }
}

export async function handleMe(request, env) {
  const u = await currentUser(request, env);
  return json({
    configured: configured(env),
    user: u ? { login: u.twitch_login, displayName: u.display_name, avatar: u.avatar_url ?? null } : null,
  });
}

/** After signing in: move this browser's sessions/overlays/bot links onto your account. */
export async function handleAdopt(request, env, ctx, url) {
  if (!sameOrigin(request, url)) return apiError('forbidden', 'Cross-site request blocked.', 403);
  const u = await currentUser(request, env);
  if (!u) return apiError('not_signed_in', 'Sign in with Twitch first.', 401);
  const key = request.headers.get('X-Owner-Key') ?? '';
  if (!TOKEN_PATTERN.test(key)) return json({ ok: true });
  const browser = await sha256Hex(key);
  if (!u.owner_key_hash) {
    await env.DB.prepare('INSERT INTO user_owners (user_id, owner_key_hash) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET owner_key_hash = COALESCE(user_owners.owner_key_hash, excluded.owner_key_hash)').bind(u.id, browser).run();
    return json({ ok: true, merged: false });
  }
  if (u.owner_key_hash !== browser) {
    await env.DB.batch([
      env.DB.prepare('UPDATE stream_sessions SET owner_key_hash = ? WHERE owner_key_hash = ?').bind(u.owner_key_hash, browser),
      env.DB.prepare('UPDATE overlay_owners SET owner_key_hash = ? WHERE owner_key_hash = ?').bind(u.owner_key_hash, browser),
      env.DB.prepare('UPDATE bot_links SET owner_key_hash = ? WHERE owner_key_hash = ?').bind(u.owner_key_hash, browser),
    ]);
    return json({ ok: true, merged: true });
  }
  return json({ ok: true, merged: false });
}

export async function handleLogout(request, env, ctx, url) {
  if (!sameOrigin(request, url)) return apiError('forbidden', 'Cross-site request blocked.', 403);
  const token = readCookie(request, COOKIE);
  if (token && TOKEN_PATTERN.test(token) && env.DB) {
    await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
  }
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': cookie(COOKIE, '', 0) },
  });
}

/** Delete the account and everything tied to it (sessions, bot links, overlay links). */
export async function handleDeleteAccount(request, env, ctx, url) {
  if (!sameOrigin(request, url)) return apiError('forbidden', 'Cross-site request blocked.', 403);
  const u = await currentUser(request, env);
  if (!u) return apiError('not_signed_in', 'Sign in with Twitch first.', 401);
  const owner = u.owner_key_hash;
  const stmts = [];
  if (owner) {
    stmts.push(
      env.DB.prepare('DELETE FROM stream_session_matches WHERE session_id IN (SELECT id FROM stream_sessions WHERE owner_key_hash = ?)').bind(owner),
      env.DB.prepare('DELETE FROM stream_sessions WHERE owner_key_hash = ?').bind(owner),
      env.DB.prepare('DELETE FROM bot_links WHERE owner_key_hash = ?').bind(owner),
      env.DB.prepare('DELETE FROM overlays WHERE id IN (SELECT overlay_id FROM overlay_owners WHERE owner_key_hash = ?)').bind(owner),
      env.DB.prepare('DELETE FROM overlay_owners WHERE owner_key_hash = ?').bind(owner),
    );
  }
  stmts.push(
    env.DB.prepare('DELETE FROM user_owners WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM auth_sessions WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id),
  );
  await env.DB.batch(stmts);
  return new Response(JSON.stringify({ deleted: true }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': cookie(COOKIE, '', 0) },
  });
}
