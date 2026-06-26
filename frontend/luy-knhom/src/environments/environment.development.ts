export const environment = {
  production: false,
  // Relative base: the Angular dev server proxies /api -> http://localhost:5023
  // (see proxy.conf.json). Tunnel ONLY the frontend (:4200) for Telegram; the
  // proxy forwards API calls to the backend on the same origin. No hardcoded
  // tunnel hostname to keep updating.
  apiBase: '/api',
};
