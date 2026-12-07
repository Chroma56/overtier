# Overtier

**Overtier** (working name) is a free, independent VALORANT streaming toolkit:
- Design your own rank overlays for OBS Studio and Streamlabs
- Track competitive sessions
- Power Twitch chat commands with live stats

> Overtier is an independent community project. It is not affiliated with or endorsed by Riot Games.
> VALORANT and Riot Games are trademarks or registered trademarks of Riot Games, Inc.

## Status: Phase 6 of 11 built (needs the D1 database to go live)

| Phase | What | State |
|---|---|---|
| 1 | Architecture, branding, app shell, status page | ✅ |
| 2 | Homepage polish, navigation, dashboard design (demo data) | ✅ |
| 3 | HenrikDev API integration: account connection, live dashboard | ✅ verified live with a real key |
| 4 | Live rank and match tracking (auto-refresh, new-match & rank-change detection) | ✅ |
| 5 | HUD Studio and 10 original templates (Pip, Strip, Column, Orbit, Dossier, Ledge, Medal, Tally, Broadcast, Recap) | ✅ |
| 6 | OBS browser-source overlays (private links, live updates, regenerate/revoke) | ✅ tested; live once D1 is connected |
| 7 | Session tracking and history | |
| 8 | Twitch sign-in and chat commands | |
| 9 | Saved presets and database | |
| 10 | Security hardening, optimisation, legal documents | |
| 11 | Full testing and production launch | |

## Getting started

- **Put it online:** [docs/SETUP.md](docs/SETUP.md). You need GitHub and Cloudflare, with nothing to install.
- **How it's built:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **API facts we rely on:** [docs/API-RESEARCH.md](docs/API-RESEARCH.md)

## Brand

- **Name:** Overtier, a temporary name meaning "climbing over the next tier". To change it, edit the text in `public/index.html` and `APP_NAME` in `wrangler.jsonc`.
- **Logo:** a chevron breaking through a tier line (`public/assets/img/logo-mark.svg`, `public/favicon.svg`, and `#i-logo` in `index.html`).
- **Colours:** midnight and charcoal surfaces, with a customisable accent. The default is **Volt** `#C8F04A`, with presets Ion, Ember, Orchid, Signal and Frost. All tokens are in `public/assets/css/tokens.css`.
- **Signature details:** a chamfered (cut) top-right corner on primary buttons and HUDs, and a short accent tick on card edges.

## Credits

- Player statistics: [HenrikDev unofficial VALORANT API](https://github.com/Henrik-3/unofficial-valorant-api)
- Game assets: [valorant-api.com](https://valorant-api.com)

## Licence

The source code is MIT-licensed (see `LICENSE`). Game assets and trademarks belong to their owners and are **not** covered by this licence.
