// Agent portraits and map thumbnails, loaded once from our backend
// (which caches valorant-api.com). Lookups work by id first, then by name.
import { api } from './api.js';

let agentsPromise = null;
let mapsPromise = null;

function index(list) {
  const byId = new Map();
  const byName = new Map();
  for (const item of list) {
    if (item.id) byId.set(String(item.id).toLowerCase(), item);
    if (item.name && !byName.has(item.name.toLowerCase())) byName.set(item.name.toLowerCase(), item);
  }
  return { byId, byName };
}

const lookup = (idx, id, name) =>
  idx?.byId.get(String(id ?? '').toLowerCase()) ?? idx?.byName.get(String(name ?? '').toLowerCase()) ?? null;

/** Resolves to an index, or null if the images can't be loaded (the UI then shows text only). */
export function loadAgents() {
  agentsPromise ??= api.get('/api/assets/agents').then((b) => index(b.agents)).catch(() => { agentsPromise = null; return null; });
  return agentsPromise;
}
export function loadMaps() {
  mapsPromise ??= api.get('/api/assets/maps').then((b) => index(b.maps)).catch(() => { mapsPromise = null; return null; });
  return mapsPromise;
}

/** @returns {string|null} agent portrait URL */
export const agentIcon = (agents, id, name) => lookup(agents, id, name)?.icon ?? null;
/** @returns {string|null} map thumbnail URL */
export const mapThumb = (maps, id, name) => lookup(maps, id, name)?.thumb ?? null;
