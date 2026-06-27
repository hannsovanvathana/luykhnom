export const environment = {
  production: false,
  // SAME-ORIGIN: the Mini App calls `/api/...` on whatever host served it (the
  // frontend tunnel). The dev-server proxy (proxy.conf.json) forwards `/api` to
  // the LOCAL backend at http://localhost:5023, which never changes. This means
  // there is NO separate, ephemeral backend tunnel URL to keep in sync — when the
  // frontend tunnel restarts you only update BotFather's Mini App URL, nothing here.
  apiBase: '/api',
};
