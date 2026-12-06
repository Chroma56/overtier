// Game assets & metadata from valorant-api.com (community API, no key needed).
// Verified 2026-12-06 against GET https://valorant-api.com/v1/competitivetiers:
//   { status: 200, data: [ { uuid, assetObjectName, tiers: [ { tier, tierName, division,
//     divisionName, color, backgroundColor, smallIcon, largeIcon, rankTriangleDownIcon,
//     rankTriangleUpIcon } ] } ] }
// The LAST entry of `data` is the current tier set. Tier numbers 0–27 (0 = Unranked,
// 1–2 unused, 3 = Iron 1 … 27 = Radiant) match the tier ids returned by HenrikDev.

import { fetchWithTimeout } from '../lib/http.js';

const BASE = 'https://valorant-api.com';

/** Returns a compact, cache-friendly list of the current competitive tiers. */
export async function fetchCompetitiveTiers() {
  const res = await fetchWithTimeout(`${BASE}/v1/competitivetiers`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`valorant-api competitivetiers HTTP ${res.status}`);
  const body = await res.json();
  const sets = Array.isArray(body?.data) ? body.data : [];
  const current = sets[sets.length - 1];
  if (!current || !Array.isArray(current.tiers)) throw new Error('valorant-api: unexpected tier payload');

  return {
    setId: current.uuid,
    tiers: current.tiers
      .filter((t) => typeof t.tier === 'number' && !/^Unused/i.test(t.tierName))
      .map((t) => ({
        tier: t.tier,
        name: titleCase(t.tierName),
        division: titleCase(t.divisionName),
        color: normaliseColor(t.color),
        smallIcon: t.smallIcon ?? null,
        largeIcon: t.largeIcon ?? null,
      })),
  };
}

/** Lightweight availability check used by the status page. */
export async function pingGameAssets() {
  const res = await fetchWithTimeout(`${BASE}/v1/version`, { headers: { Accept: 'application/json' } }, 4000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  return { version: body?.data?.version ?? null };
}

function titleCase(s = '') {
  return String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

// valorant-api colours are RRGGBBAA without '#'. Return #RRGGBB.
function normaliseColor(c) {
  return /^[0-9a-f]{6,8}$/i.test(c ?? '') ? `#${c.slice(0, 6)}` : null;
}
