import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { isDevMode } from '@angular/core';

// In development, force-unregister any leftover service workers AND wipe the
// Cache Storage they populated — otherwise an offline-first cache keeps serving
// a stale bundle and the app never updates on device.
if (isDevMode() && typeof navigator !== 'undefined') {
  const tasks: Promise<unknown>[] = [];
  if (navigator.serviceWorker) {
    tasks.push(
      navigator.serviceWorker.getRegistrations().then((regs) =>
        Promise.all(regs.map((r) => r.unregister())).then((res) => res.some(Boolean)),
      ),
    );
  }
  if (typeof caches !== 'undefined') {
    tasks.push(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))).then((res) => res.some(Boolean))));
  }
  Promise.all(tasks).then((results) => {
    // Only reload if we actually cleared something, to avoid a reload loop.
    if (results.some(Boolean)) {
      console.log('[Dev] Cleared stale service worker / caches — reloading.');
      window.location.reload();
    }
  });
}

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
