import { lazy } from 'react';

const KEY = 'raven-reloaded-at';
const RETRY_AFTER_MS = 60 * 1000;

/** True the first time in a minute, so a file that stays missing shows the error instead of reloading forever. */
function mayReload() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) || 0) < RETRY_AFTER_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
    return true;
  } catch { return false; }   // storage blocked: no way to tell a first try from a loop
}

/**
 * React.lazy for code that an update of the site may have renamed. A tab opened before the update asks for a file
 * that is gone, so load the page again: the view is in the URL, and the new page knows the new file names.
 */
export default function lazyPage(load) {
  return lazy(() => load().catch((error) => {
    if (navigator.onLine && mayReload()) {
      window.location.reload();
      return new Promise(() => {});   // keep the placeholder up until the page is replaced
    }
    error.needsReload = true;   // React remembers a failed load, so only a fresh page can try again
    throw error;
  }));
}
