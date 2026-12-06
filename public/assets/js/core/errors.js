// Every error the user can see, in one place, written in plain language.
// The backend sends a `code`; pages look it up here to show a title, an
// explanation and (when useful) a button.

export const ERRORS = {
  no_account: {
    tone: 'info',
    title: 'Connect your VALORANT account',
    message: 'Add your Riot ID and region to see your live rank, matches and session stats. You never need your Riot password.',
    action: { label: 'Connect account', href: '/settings#account' },
  },
  not_found: {
    tone: 'warning',
    title: "We couldn't find that player",
    message: 'Check the name and the tag after the #. Spaces count, capital letters don\'t. Also make sure the region is the one you play on.',
    action: { label: 'Edit Riot ID', href: '/settings#account' },
  },
  invalid_region: {
    tone: 'warning',
    title: 'That region looks wrong',
    message: 'This account exists, but has no data in the selected region. Pick the region you play on (for example EU or NA).',
    action: { label: 'Change region', href: '/settings#account' },
  },
  no_rank: {
    tone: 'info',
    title: 'No competitive rank yet',
    message: 'This account has no ranked games this act. Finish your placement matches and your rank will appear here.',
  },
  missing_key: {
    tone: 'warning',
    title: 'No API key set up',
    message: 'Overtier needs a HenrikDev API key to read stats. The site owner adds one in Cloudflare; see Help → Get a HenrikDev API key.',
    action: { label: 'How to get a key', href: '/help#api-key' },
  },
  invalid_key: {
    tone: 'error',
    title: 'The API key was rejected',
    message: 'The HenrikDev key is invalid, expired or revoked. Create a new key in the HenrikDev dashboard and update it.',
    action: { label: 'How to get a key', href: '/help#api-key' },
  },
  rate_limited: {
    tone: 'warning',
    title: 'Slowing down for a moment',
    message: 'The stats provider is limiting requests right now. Your last known stats stay on screen and Overtier retries automatically.',
  },
  upstream_down: {
    tone: 'error',
    title: 'The stats provider is down',
    message: "HenrikDev isn't responding. This is usually temporary. Your last known stats stay on screen until it's back.",
    action: { label: 'View status', href: '/status' },
  },
  network: {
    tone: 'error',
    title: "You're offline",
    message: "Overtier couldn't reach the internet. Check your connection; we'll retry automatically.",
  },
  unknown: {
    tone: 'error',
    title: 'Something went wrong',
    message: 'An unexpected error happened. Try again in a moment; if it keeps happening, check the Status page.',
    action: { label: 'View status', href: '/status' },
  },
};

export function describeError(code) {
  return ERRORS[code] ?? ERRORS.unknown;
}
