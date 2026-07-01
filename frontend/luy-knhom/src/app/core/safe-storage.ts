/**
 * Safe localStorage wrapper.
 *
 * WHY: accessing `window.localStorage` can THROW (not just return null) in some
 * mobile webviews — notably iOS Safari / the Telegram in-app browser in private
 * mode or with "Block All Cookies" enabled, where the property getter itself
 * raises a SecurityError. Because AuthService and PrefsService read storage in
 * field initializers at app bootstrap, an uncaught throw there kills the whole
 * Angular bootstrap → blank white screen on mobile while desktop works fine.
 *
 * This wrapper degrades to an in-memory Map so the app always boots. Data won't
 * persist across reloads when real storage is unavailable, but the app runs.
 */

const memory = new Map<string, string>();

let available: boolean | null = null;

/** Probe storage ONCE. Guards against the getter itself throwing. */
function storageWorks(): boolean {
  if (available !== null) return available;
  try {
    const k = '__lk_probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    available = true;
  } catch {
    available = false;
  }
  return available;
}

export const safeStorage = {
  getItem(key: string): string | null {
    if (storageWorks()) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        /* fall through to memory */
      }
    }
    return memory.has(key) ? memory.get(key)! : null;
  },

  setItem(key: string, value: string): void {
    memory.set(key, value);
    if (storageWorks()) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        /* keep the in-memory copy */
      }
    }
  },

  removeItem(key: string): void {
    memory.delete(key);
    if (storageWorks()) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* no-op */
      }
    }
  },
};
