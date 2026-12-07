// This browser's private owner key: proves to the server that sessions (and the overlays
// that show them) belong to you. Created once, kept in this browser; the server stores
// only a hash. Phase 8–9 moves ownership to your signed-in account.

const KEY = 'overtier.owner.v1';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function ownerKey() {
  let k = null;
  try { k = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (!TOKEN.test(k ?? '')) {
    k = newKey();
    try { localStorage.setItem(KEY, k); } catch { /* storage blocked */ }
  }
  return k;
}

export const ownerHeader = () => ({ 'X-Owner-Key': ownerKey() });
