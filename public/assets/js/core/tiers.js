// Rank names & icons, loaded once from our backend (which caches valorant-api.com).
import { api } from './api.js';

let cache = null;

/** Returns Map<tierNumber, {tier, name, division, color, smallIcon, largeIcon}> or null if unavailable. */
export async function loadTiers() {
  if (cache) return cache;
  try {
    const body = await api.get('/api/assets/tiers');
    cache = new Map(body.tiers.map((t) => [t.tier, t]));
    return cache;
  } catch {
    return null; // callers fall back to text-only rank display
  }
}
