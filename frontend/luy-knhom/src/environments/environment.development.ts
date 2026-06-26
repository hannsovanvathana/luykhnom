export const environment = {
  production: false,
  // Dev calls the backend tunnel DIRECTLY (cross-origin; the backend allows any
  // origin via CORS). This avoids the dev-server /api proxy, which only reloads
  // its target on a full `ng serve` restart and otherwise 500s every API call.
  // Editing this file hot-reloads automatically — no restart needed.
  // When the backend tunnel URL changes, update it here.
  apiBase: 'https://behind-accent-pathology-plane.trycloudflare.com/api',
};
