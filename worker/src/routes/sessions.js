// Stream sessions (Phase 7).
//
//   GET    /api/sessions/active?puuid=&region=&platform=   current session summary (or null)
//   POST   /api/sessions/start      { puuid, region, platform }
//   POST   /api/sessions/end        { sessionId }
//   POST   /api/sessions/reset      { puuid, region, platform }   discard current, start fresh
//   GET    /api/sessions/history?puuid=                     past sessions (newest first)
//   DELETE /api/sessions/:id                                  delete a past session
//
// Every request carries X-Owner-Key: a random key kept in the streamer's browser.
// Only its SHA-256 hash is stored, and only that browser can see/change its sessions.
// Matches are added whenever the session is read (dashboard, session page or OBS feed).

import { json, apiError, readJson, tooManyRequests } from '../lib/http.js';
import { sha256Hex, TOKEN_PATTERN } from '../lib/crypto.js';
import { getDashboardData, UUID, REGION_IDS, PLATFORM_IDS } from './player.js';
import { isSessionMatch, summariseSession } from '../../../public/assets/js/shared/session.js';
import { resolveOwner } from './auth.js';

const noDb = () => apiError('db_not_configured', 'Sessions need the database. See the setup guide, Step 5.', 503);
const sameOrigin = (request, url) => { const o = request.headers.get('Origin'); return !o || o === url.origin; };

export async function ownerHashFrom(request) {
  const key = request.headers.get('X-Owner-Key') ?? '';
  return TOKEN_PATTERN.test(key) ? sha256Hex(key) : null;
}

function player(src) {
  const get = (k) => (src instanceof URLSearchParams ? src.get(k) : src?.[k]);
  const puuid = get('puuid') ?? '';
  const region = String(get('region') ?? '').toLowerCase();
  const platform = String(get('platform') ?? 'pc').toLowerCase();
  return UUID.test(puuid) && REGION_IDS.has(region) && PLATFORM_IDS.has(platform) ? { puuid, region, platform } : null;
}

const rowToMatch = (r) => ({
  matchId: r.match_id, startedAt: r.started_at, result: r.result, completed: true,
  map: r.map, mapId: r.map_id, agent: r.agent, agentId: r.agent_id,
  kills: r.kills, deaths: r.deaths, assists: r.assists, score: r.score,
  roundsWon: r.rounds_won, roundsLost: r.rounds_lost,
  headshots: r.headshots, bodyshots: r.bodyshots, legshots: r.legshots,
  rrChange: r.rr_change,
});

async function freshData(env, ctx, p) {
  try { return await getDashboardData(env, ctx, p); } catch { return null; }
}

/** Store any new qualifying matches, then return the session summary. Used by the OBS feed too. */
export async function syncAndSummarise(env, session, data) {
  if (data && !data.stale) {
    const hist = new Map((data.history ?? []).map((h) => [h.matchId, h]));
    const stmts = [];
    for (const m of data.matches ?? []) {
      if (!isSessionMatch(m, session.started_at)) continue;
      const h = hist.get(m.matchId);
      const rr = Number.isFinite(h?.change) ? h.change : Number.isFinite(m.rrChange) ? m.rrChange : null;
      stmts.push(env.DB.prepare(
        `INSERT OR IGNORE INTO stream_session_matches (session_id, match_id, started_at, result, map, map_id, agent, agent_id, kills, deaths, assists, score, rounds_won, rounds_lost, headshots, bodyshots, legshots, rr_change, tier_after, rr_after)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(session.id, m.matchId, m.startedAt, m.result, m.map ?? null, m.mapId ?? null, m.agent ?? null, m.agentId ?? null,
        m.kills | 0, m.deaths | 0, m.assists | 0, m.score | 0, m.roundsWon | 0, m.roundsLost | 0,
        m.headshots | 0, m.bodyshots | 0, m.legshots | 0, rr, Number.isFinite(h?.tier) ? h.tier : null, Number.isFinite(h?.rr) ? h.rr : null));
      // RR history can arrive after the match itself: fill it in once it's known.
      if (rr !== null) {
        stmts.push(env.DB.prepare('UPDATE stream_session_matches SET rr_change = ? WHERE session_id = ? AND match_id = ? AND rr_change IS NULL').bind(rr, session.id, m.matchId));
      }
    }
    if (stmts.length) await env.DB.batch(stmts);
  }
  const { results } = await env.DB.prepare('SELECT * FROM stream_session_matches WHERE session_id = ? ORDER BY started_at').bind(session.id).all();
  return summariseSession(session, (results ?? []).map(rowToMatch), data?.rank ? { tier: data.rank.tier, rr: data.rank.rr } : null);
}

export async function findActive(env, ownerHash, puuid) {
  return env.DB.prepare('SELECT * FROM stream_sessions WHERE owner_key_hash = ? AND puuid = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1')
    .bind(ownerHash, puuid).first();
}

async function startSession(env, ctx, owner, p) {
  const data = await freshData(env, ctx, p);
  const id = crypto.randomUUID();
  const started = new Date().toISOString();
  await env.DB.prepare('INSERT INTO stream_sessions (id, owner_key_hash, puuid, region, platform, started_at, start_tier, start_rr) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, owner, p.puuid, p.region, p.platform, started, data?.rank?.tier ?? null, Number.isFinite(data?.rank?.rr) ? data.rank.rr : null).run();
  const session = { id, started_at: started, ended_at: null, start_tier: data?.rank?.tier ?? null, start_rr: data?.rank?.rr ?? null };
  return summariseSession(session, [], data?.rank ? { tier: data.rank.tier, rr: data.rank.rr } : null);
}

// ── handlers ──────────────────────────────────────────────────────────────
async function guard(request, env, url, { write = false } = {}) {
  if (!env.DB) return { error: noDb() };
  if (write && !sameOrigin(request, url)) return { error: apiError('forbidden', 'Cross-site request blocked.', 403) };
  if (tooManyRequests(request, write ? 20 : 120, write ? 'session-write' : 'session-read')) return { error: apiError('rate_limited', 'Too many requests. Please wait a minute.', 429) };
  const owner = await resolveOwner(request, env); // your account when signed in, else this browser
  if (!owner) return { error: apiError('forbidden', 'This browser has no session key.', 403) };
  return { owner };
}

export async function handleActive(request, env, ctx, url) {
  const { owner, error } = await guard(request, env, url);
  if (error) return error;
  const p = player(url.searchParams);
  if (!p) return apiError('bad_input', 'Connect your VALORANT account first.', 400);
  const s = await findActive(env, owner, p.puuid);
  if (!s) return json({ active: null });
  return json({ active: await syncAndSummarise(env, s, await freshData(env, ctx, p)) });
}

export async function handleStart(request, env, ctx, url) {
  const { owner, error } = await guard(request, env, url, { write: true });
  if (error) return error;
  const p = player(await readJson(request));
  if (!p) return apiError('bad_input', 'Connect your VALORANT account first.', 400);
  if (await findActive(env, owner, p.puuid)) return apiError('session_active', 'A session is already running. End or reset it first.', 409);
  return json({ active: await startSession(env, ctx, owner, p) }, 201);
}

export async function handleEnd(request, env, ctx, url) {
  const { owner, error } = await guard(request, env, url, { write: true });
  if (error) return error;
  const body = await readJson(request);
  if (!UUID.test(body?.sessionId ?? '')) return apiError('bad_input', 'Missing session.', 400);
  const s = await env.DB.prepare('SELECT * FROM stream_sessions WHERE id = ? AND owner_key_hash = ? AND ended_at IS NULL').bind(body.sessionId, owner).first();
  if (!s) return apiError('session_not_found', 'That session has already ended.', 404);

  const data = await freshData(env, ctx, { puuid: s.puuid, region: s.region, platform: s.platform });
  await syncAndSummarise(env, s, data); // final sync before closing
  const ended = { ...s, ended_at: new Date().toISOString(), end_tier: data?.rank?.tier ?? null, end_rr: Number.isFinite(data?.rank?.rr) ? data.rank.rr : null };
  const summary = await syncAndSummarise(env, ended, null);
  await env.DB.prepare('UPDATE stream_sessions SET ended_at = ?, end_tier = ?, end_rr = ?, summary_json = ? WHERE id = ?')
    .bind(ended.ended_at, ended.end_tier, ended.end_rr, JSON.stringify(summary), s.id).run();
  return json({ ended: summary });
}

export async function handleReset(request, env, ctx, url) {
  const { owner, error } = await guard(request, env, url, { write: true });
  if (error) return error;
  const p = player(await readJson(request));
  if (!p) return apiError('bad_input', 'Connect your VALORANT account first.', 400);
  const s = await findActive(env, owner, p.puuid);
  if (s) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM stream_session_matches WHERE session_id = ?').bind(s.id),
      env.DB.prepare('DELETE FROM stream_sessions WHERE id = ?').bind(s.id),
    ]);
  }
  return json({ active: await startSession(env, ctx, owner, p) }, 201);
}

export async function handleHistory(request, env, ctx, url) {
  const { owner, error } = await guard(request, env, url);
  if (error) return error;
  const puuid = url.searchParams.get('puuid') ?? '';
  if (!UUID.test(puuid)) return apiError('bad_input', 'Invalid player.', 400);
  const { results } = await env.DB.prepare(
    'SELECT summary_json FROM stream_sessions WHERE owner_key_hash = ? AND puuid = ? AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 30',
  ).bind(owner, puuid).all();
  return json({ sessions: (results ?? []).map((r) => { try { return JSON.parse(r.summary_json); } catch { return null; } }).filter(Boolean) });
}

export async function handleDeleteSession(request, env, ctx, url, [id]) {
  const { owner, error } = await guard(request, env, url, { write: true });
  if (error) return error;
  const s = await env.DB.prepare('SELECT id FROM stream_sessions WHERE id = ? AND owner_key_hash = ?').bind(id, owner).first();
  if (!s) return apiError('session_not_found', 'Session not found.', 404);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM stream_session_matches WHERE session_id = ?').bind(id),
    env.DB.prepare('DELETE FROM stream_sessions WHERE id = ?').bind(id),
  ]);
  return json({ deleted: true });
}
