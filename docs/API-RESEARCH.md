# API research notes (checked 5–6 December 2026)

Facts below come from each provider's own documentation or from a live request.
Anything not confirmed is marked **UNCONFIRMED** and will be tested with a real key before being relied on.

## HenrikDev unofficial VALORANT API

- **Docs:** <https://docs.henrikdev.xyz/llms.txt> (index), OpenAPI spec at <https://api.henrikdev.xyz/openapi.json> (v4.6.0). Status page: <https://status.henrikdev.xyz/>
- **Base URL:** `https://api.henrikdev.xyz`
- **Auth:** API key in the `Authorization` header, or in the `api_key` query parameter. We use the header only, server-side. Whether the header value needs a prefix is **UNCONFIRMED** and will be tested in Phase 3.
- **Keys:** created at <https://api.henrikdev.xyz/dashboard/>, which requires joining the HenrikDev Discord.
  - **Basic:** 30 requests per minute, issued instantly.
  - **Enhanced:** 90 requests per minute, needs a review, for public sites.
  - **Production:** granted only with a valid reason.
- **Rate limits:** applied per key. Each call costs 1, plus 1 for every background Riot request; cached or stored data costs nothing extra. Over the limit returns HTTP 429. Useful headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.
- **Regions** (`affinity`): `na eu ap kr br latam`. **Platforms:** `pc console`.

**Used by Overtier (Phase 3):**
- `/valorant/v2/account/{name}/{tag}` for account lookup.
- `/valorant/v3/by-puuid/mmr/{affinity}/{platform}/{puuid}`, `/valorant/v2/by-puuid/mmr-history/{affinity}/{platform}/{puuid}` and `/valorant/v4/by-puuid/matches/{affinity}/{platform}/{puuid}?mode=competitive&size=10` for the dashboard.
- PUUID paths keep working after a Riot ID change.
- The key is sent as the raw value of the `Authorization` header (no prefix). Confirmed working with a real key on 7 December 2026.

| Need | Endpoint (GET) |
|---|---|
| Account by Riot ID | `/valorant/v2/account/{name}/{tag}` |
| Account by PUUID | `/valorant/v2/by-puuid/account/{puuid}` |
| Rank, RR, peak, leaderboard place | `/valorant/v3/mmr/{affinity}/{platform}/{name}/{tag}` · `/valorant/v3/by-puuid/mmr/{affinity}/{platform}/{puuid}` |
| Recent RR changes | `/valorant/v2/mmr-history/{affinity}/{platform}/{name}/{tag}` |
| Full stored RR history (graph) | `/valorant/v2/stored-mmr-history/{affinity}/{platform}/{name}/{tag}?size=&page=` |
| Match history with full stats | `/valorant/v4/matches/{affinity}/{platform}/{name}/{tag}?mode=competitive&size=` (size max 10) |
| Single match | `/valorant/v4/match/{affinity}/{match_id}` |
| Leaderboard | `/valorant/v3/leaderboard/{affinity}/{platform}` |

**Key fields:**
- **v3 mmr:**
  - `current.tier.{id,name}`, `current.rr`, `current.last_change`, `current.leaderboard_placement`
  - `peak.tier`, `peak.season`
- **MMR history item:** `match_id`, `tier`, `rr`, `last_change`, `date`, `map`
- **v4 match:**
  - `metadata.match_id`, `started_at`, `is_completed`, `queue.id`, `map.name`
  - `players[].stats.{score,kills,deaths,assists,headshots,bodyshots,legshots}`, `players[].agent.name`, `players[].team_id`
  - `teams[].won`, `teams[].rounds.{won,lost}`
- **Errors:** `{"status":N,"errors":[{"code":N,"message":"…"}]}`

  | Code | Meaning |
  |---|---|
  | 22 | Account not found |
  | 6 | Invalid region |
  | 25 | No MMR data |
  | 42 | Invalid platform |
  | HTTP 401 / 403 | Missing / invalid key |
  | HTTP 429 | Rate limited |

**Terms:**
- Players must consent before their data is used.
- Not allowed: large analytics projects, store checkers, showing hidden names.
- Credit HenrikDev.
- Not endorsed by Riot Games.

## valorant-api.com (game assets)

- No key needed. Base URL: `https://valorant-api.com`. Add `?language=` for other languages.
- Verified live: `GET /v1/competitivetiers` returns `data[]`, and the **last** entry is the current set. `tiers[]` has `tier`, `tierName`, `divisionName`, `color` (RRGGBBAA), `smallIcon` and `largeIcon`.
- Tier numbers run from 0 (Unranked) to 27 (Radiant); 1 and 2 are unused. They match HenrikDev's `tier.id`.
- Other endpoints: `/v1/agents`, `/v1/maps`, `/v1/playercards`, `/v1/version`.
- Images are served from `media.valorant-api.com`.
- States it is unofficial and not endorsed by Riot Games.

## Twitch (Phase 8)

- **Authorization code flow:**
  - Authorize at `https://id.twitch.tv/oauth2/authorize` (`response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`).
  - Exchange the code at `POST https://id.twitch.tv/oauth2/token`.
- **Validation:** `GET https://id.twitch.tv/oauth2/validate`. Twitch requires this at startup and **every hour**.
- **Revoke:** `POST https://id.twitch.tv/oauth2/revoke`.
- **Identity:** `GET https://api.twitch.tv/helix/users` with a user token. No scope is needed for basic identity.
- The Nightbot and StreamElements command replies do **not** need Twitch OAuth. They fetch our plain-text URL.

## Riot Games official API (future)

- Every product serving players must be registered at <https://developer.riotgames.com>.
- VALORANT data requires a **production key**, and Riot Sign On (RSO) is only available with one. Personal keys aren't supported for VALORANT.
- **Endpoints:** `val-match-v1`, `val-ranked-v1` (leaderboards), `val-content-v1`, `val-status-v1`.
- **Policy points we follow:**
  - No MMR or ELO calculators: we never estimate hidden MMR.
  - Don't reveal players who chose to be hidden.
  - No in-match advantage.
  - Players must opt in.
  - Keys stay server-side.
  - A free tier must exist.
- Our `StatsProvider` contract lets a `riot.js` provider replace HenrikDev after approval.

## Functional reference (feature list only)

The reference site offers:
- A browser-source rank overlay with many layout styles
- Session W/L and RR, K/D, HS% and recent-match displays
- A stream recap scene
- Setup using Riot ID, region and a personal HenrikDev key, with Twitch login for a profile

No design, code, text or assets were copied.
