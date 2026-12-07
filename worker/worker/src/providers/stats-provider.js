// ─────────────────────────────────────────────────────────────────────────────
// Statistics provider CONTRACT.
//
// The website and overlays never talk to HenrikDev (or Riot) directly. They call our
// own /api routes, and those routes call a "provider" that implements the methods
// below and returns OUR data shapes. To switch to the official Riot API later we
// write a new provider file with the same methods — nothing in /public changes.
//
// Implemented in Phase 3: providers/henrikdev.js
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Regions and platforms accepted by HenrikDev (verified in its OpenAPI spec v4.6.0).
 * HenrikDev calls the region "affinity".
 */
export const REGIONS = Object.freeze([
  { id: 'eu', label: 'Europe' },
  { id: 'na', label: 'North America' },
  { id: 'ap', label: 'Asia Pacific' },
  { id: 'kr', label: 'Korea' },
  { id: 'br', label: 'Brazil' },
  { id: 'latam', label: 'Latin America' },
]);

export const PLATFORMS = Object.freeze([
  { id: 'pc', label: 'PC' },
  { id: 'console', label: 'Console' },
]);

/**
 * @typedef {Object} RiotId
 * @property {string} name   Game name; may contain spaces and non-Latin characters.
 * @property {string} tag    Tag line without '#'.
 */

/**
 * @typedef {Object} PlayerAccount
 * @property {string} puuid
 * @property {string} name
 * @property {string} tag
 * @property {string} region
 * @property {number|null} accountLevel
 * @property {string|null} cardId
 */

/**
 * @typedef {Object} RankSnapshot
 * @property {number} tier            0–27 (matches valorant-api tier numbers)
 * @property {string} tierName
 * @property {number|null} rr         Ranked Rating 0–100 (null if unavailable — never guessed)
 * @property {number|null} lastChange RR change from the latest game
 * @property {{tier:number, tierName:string, season:string|null}|null} peak
 * @property {number|null} leaderboardRank
 * @property {string} fetchedAt       ISO time we received it
 */

/**
 * @typedef {Object} MatchSummary
 * @property {string} matchId
 * @property {string} startedAt       ISO time
 * @property {string} queue           e.g. "competitive"
 * @property {boolean} completed
 * @property {string} map
 * @property {string} agent
 * @property {'win'|'loss'|'draw'} result
 * @property {number} roundsWon
 * @property {number} roundsLost
 * @property {number} kills
 * @property {number} deaths
 * @property {number} assists
 * @property {number} score           total combat score (ACS = score / rounds)
 * @property {number} headshots
 * @property {number} bodyshots
 * @property {number} legshots
 * @property {number|null} rrChange   from RR history, joined by matchId; null if unknown
 */

/**
 * Every provider must implement these async methods and throw ProviderError on failure.
 * @typedef {Object} StatsProvider
 * @property {string} id
 * @property {(id: RiotId) => Promise<PlayerAccount>} getAccount
 * @property {(a: {region:string, platform:string, puuid:string}) => Promise<RankSnapshot>} getRank
 * @property {(a: {region:string, platform:string, puuid:string, size?:number}) => Promise<MatchSummary[]>} getCompetitiveMatches
 * @property {(a: {region:string, platform:string, puuid:string}) => Promise<Array<{matchId:string, rrChange:number|null, tier:number, rr:number|null, date:string}>>} getRankHistory
 * @property {() => Promise<{ok:boolean, detail?:string}>} ping
 */

/** Error with a stable code the website can turn into a friendly message. */
export class ProviderError extends Error {
  /**
   * @param {'invalid_key'|'missing_key'|'not_found'|'invalid_region'|'no_rank'|'rate_limited'|'upstream_down'|'bad_input'|'unknown'} code
   * @param {string} message
   * @param {{status?:number, retryAfter?:number}} [meta]
   */
  constructor(code, message, meta = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = meta.status ?? 502;
    this.retryAfter = meta.retryAfter ?? null;
  }
}

/**
 * Validate a Riot ID typed by a user. Accepts "Name#TAG" with spaces and Unicode in the
 * name. Riot limits: game name 3–16 characters, tag 3–5 characters.
 * @returns {RiotId|null}
 */
export function parseRiotId(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const hash = trimmed.lastIndexOf('#');
  if (hash <= 0) return null;
  const name = trimmed.slice(0, hash).trim();
  const tag = trimmed.slice(hash + 1).trim();
  const nameLen = [...name].length;
  const tagLen = [...tag].length;
  if (nameLen < 3 || nameLen > 16 || tagLen < 3 || tagLen > 5) return null;
  // Control characters and path separators are never valid.
  if (/[\u0000-\u001f\u007f/\\?#]/.test(name + tag)) return null;
  return { name, tag };
}
