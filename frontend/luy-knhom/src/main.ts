import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { isDevMode } from '@angular/core';

// In development, force-unregister any leftover service workers
// that might be intercepting and caching assets offline-first.
if (isDevMode() && typeof navigator !== 'undefined' && navigator.serviceWorker) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      registration.unregister().then((success) => {
        if (success) {
          console.log('[Dev] Leftover Service Worker unregistered.');
          window.location.reload();
        }
      });
    }
  });
}

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
