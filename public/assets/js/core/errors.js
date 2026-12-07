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
  bad_input: {
    tone: 'warning',
    title: "That doesn't look like a Riot ID",
    message: 'Type it as Name#TAG, exactly as shown in VALORANT. The name is 3–16 characters and the tag after # is 3–5.',
    action: { label: 'Edit Riot ID', href: '/settings#account' },
  },
  timeout: {
    tone: 'error',
    title: 'That took too long',
    message: 'The server took too long to answer. Please try again.',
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
    message: "Overtier couldn't reach the internet. Check your connection; it reconnects automatically as soon as you're back online.",
  },
  session_active: {
    tone: 'warning',
    title: 'A session is already running',
    message: 'End or reset the current session before starting a new one.',
  },
  session_not_found: {
    tone: 'warning',
    title: 'Session not found',
    message: 'It may already have ended. Refresh the page.',
  },
  internal: {
    tone: 'error',
    title: 'Server error',
    message: 'Something failed on the Overtier server. It retries automatically; if it keeps happening, check the Status page.',
    action: { label: 'View status', href: '/status' },
  },
  unknown_route: {
    tone: 'warning',
    title: 'Server needs updating',
    message: "The website and the server code are out of sync. Upload the latest 'worker' folder to GitHub and wait for Cloudflare to deploy it.",
  },
  db_not_configured: {
    tone: 'warning',
    title: 'Database not set up yet',
    message: 'OBS links are stored in a Cloudflare D1 database. Follow Step 5 of the setup guide to create it.',
  },
  overlay_not_found: {
    tone: 'warning',
    title: 'Link not found',
    message: 'This overlay link was revoked or replaced. Create a new one in HUD Studio.',
  },
  forbidden: {
    tone: 'error',
    title: 'Not allowed',
    message: 'Only the browser that created this link can change it.',
  },
  no_backend: {
    tone: 'info',
    title: 'No backend in local preview',
    message: 'This copy is running from your computer without the Cloudflare backend. Use your live site to test real data.',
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
