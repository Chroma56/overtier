# Architecture

## Why this stack

| Choice | Reason |
|---|---|
| **Plain HTML, CSS and JavaScript (ES modules), no build step** | The owner works without local tooling. Every file can be read and edited directly on GitHub. OBS overlays load fast with zero framework overhead. |
| **One Cloudflare Worker serving both the website and the API** | A single address means no cross-site requests and no CORS to configure. Static files are served free and fast. Secrets stay on the server. It deploys automatically from GitHub. |
| **Cloudflare D1 (SQLite)** | Saves overlays, sessions and commands. Prepared statements prevent SQL injection. |
| **Cloudflare Cache API** | One upstream request is shared by every viewer and OBS source, which protects the HenrikDev rate limit of 30 requests per minute. |
| **System fonts** | No font downloads or third-party requests, and instant rendering in OBS. |

This replaces the originally suggested React, Vite and Tailwind stack, because those need Node.js installed to build. The structure below keeps the same separation of concerns, so it can be migrated later if wanted.

## Folder map

```
public/                 ← everything the browser downloads (served by Cloudflare as-is)
  index.html            ← website shell: sidebar, top bar, icon sprite
  overlay/index.html    ← OBS browser-source page (transparent, no site UI). Built in Phase 6
  _headers              ← security headers (Content-Security-Policy etc.)
  assets/css/           ← tokens.css (brand), base, components, layout, pages
  assets/js/main.js     ← website entry point
  assets/js/core/       ← shared modules: router, safe HTML (dom), api client, toasts, prefs, motion, tiers
  assets/js/core/player-data.js ← the ONE place pages get player stats (demo now, /api in Phase 3)
  assets/js/core/errors.js      ← every user-facing error message
  assets/js/shared/     ← pure maths & rank names, shared with the Worker (stats.js, ranks.js)
  assets/js/data/demo.js← labelled demo player (never a fallback for real data)
  assets/js/components/ ← reusable widgets (rank-chart.js)
  assets/js/pages/      ← one file per page, loaded only when opened (lazy loading)
worker/src/             ← server code (Cloudflare Worker)
  index.js              ← routing: /api/* and /overlay/*
  lib/http.js           ← JSON responses, errors, timeouts, shared cache
  routes/               ← one file per API area (health now; player, sessions, overlays… later)
  providers/            ← external APIs behind replaceable adapters
    stats-provider.js   ← the contract every stats provider implements, plus Riot ID validation
    game-assets.js      ← valorant-api.com (rank icons, agents, maps)
    henrikdev.js        ← Phase 3
migrations/             ← database schema (D1)
docs/                   ← guides and research
tools/preview.ps1       ← local preview without installing anything
```

## Request flow

```
Browser / OBS ──► Cloudflare
                   ├─ /assets/*, /, /studio …  → static file from public/ (SPA fallback to index.html)
                   ├─ /api/*                   → Worker → cache? → provider (HenrikDev / valorant-api) → our JSON shape
                   └─ /overlay/<id>            → Worker → overlay page (the id is validated in Phase 6)
```

The website and overlays only ever call **our** `/api/*`. They never call HenrikDev directly, so:
- API keys never reach the browser or the overlay URL.
- The provider can be swapped (for example for the official Riot API) by adding one file in `worker/src/providers/`.

## Internal API (planned)

| Route | Phase | Purpose |
|---|---|---|
| `GET /api/health` | 1 ✅ | Status page data |
| `GET /api/meta` | 1 ✅ | Regions and platforms |
| `GET /api/assets/tiers` | 1 ✅ | Rank names and icons (cached for 12 hours) |
| `GET /api/player/lookup?riotId=&region=&platform=` | 3 | Validate and resolve a Riot ID |
| `GET /api/player/:id/rank`, `/matches`, `/history` | 3–4 | Live stats |
| `POST/GET /api/sessions…` | 7 | Session tracking |
| `GET/POST/PATCH/DELETE /api/overlays…` | 6, 9 | Saved overlays, regenerate or revoke links |
| `GET /api/overlay-data/:token` | 6 | Data feed for one OBS overlay |
| `GET /api/cmd/:token/:command` | 8 | Plain-text replies for Nightbot, StreamElements and Streamer.bot |
| `/api/auth/twitch/*` | 8 | Twitch OAuth (with state check and hourly token validation) |

## Security rules (enforced from Phase 1)

- All dynamic text goes through `html\`\`` in `core/dom.js`, which escapes it and prevents XSS. Toasts use `textContent`.
- The Content-Security-Policy allows scripts only from our own domain, and images only from our domain and `media.valorant-api.com`.
- The API sends no CORS headers, so other sites can't read it.
- Errors are logged by message only. Request headers and keys are never logged.
- Secrets are set only in the Cloudflare dashboard (**Variables and Secrets**), never in files.
