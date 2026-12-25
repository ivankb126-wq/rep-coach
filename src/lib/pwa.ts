import { useEffect, useState } from 'preact/hooks';
import { imageUrl } from './dataset';
import { loadKind, type GymSettings } from './engine';
import { shownExercise } from './guides';
import { home } from './home';
import { allExercises } from './program';
import type { Program } from './types';

// Installing, offline use and updates (spec 1). The service worker itself is sw/sw.js.

/** Opened from the Home Screen icon, not in a browser tab. */
export function isInstalled(): boolean {
  return (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
}

export function isIPhone(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints): boolean {
  return /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
}

// ---------- Updates ----------

let waiting: ServiceWorker | null = null;
let updating = false;
const listeners = new Set<(ready: boolean) => void>();

function setWaiting(w: ServiceWorker | null) {
  waiting = w;
  for (const l of listeners) l(w !== null);
}

const UPDATE_CHECK_MS = 60 * 60 * 1000;

/** Starts offline support. A new version is downloaded in the background and waits until Ivan taps Update (or closes the app). */
export async function startServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' });
    const watch = (w: ServiceWorker | null) => {
      const check = () => {
        // Without a controller this is the very first install: nothing to update.
        if (w?.state === 'installed' && navigator.serviceWorker.controller) setWaiting(w);
      };
      w?.addEventListener('statechange', check);
      check();
    };
    if (reg.waiting) watch(reg.waiting);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (updating) location.reload();
      else setWaiting(null);
    });

    let checked = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - checked < UPDATE_CHECK_MS) return;
      checked = Date.now();
      void reg.update().catch(() => {});
    });
    (await navigator.serviceWorker.ready).active?.postMessage({ type: 'repair' });
  } catch {
    // Not available (private browsing, for example): the app still works online.
  }
}

export function applyUpdate() {
  updating = true;
  waiting?.postMessage({ type: 'update' });
}

export function useUpdateReady(): boolean {
  const [ready, setReady] = useState(waiting !== null);
  useEffect(() => {
    listeners.add(setReady);
    setReady(waiting !== null);
    return () => {
      listeners.delete(setReady);
    };
  }, []);
  return ready;
}

/** Asks the browser not to clear the app's data when space runs low. */
export function keepStorage() {
  void navigator.storage?.persist?.().catch(() => {});
}

// ---------- Photos for the gym without signal ----------

/** Both photos of every plan exercise, in the version this gym uses (Smith machine squat, for example). */
export function planPhotoUrls(p: Program, gym: GymSettings): string[] {
  const ids = allExercises(p).map((ex) => shownExercise(ex, loadKind(ex, gym)).datasetId);
  return [...new Set(ids)].flatMap((id) => [imageUrl(id, 0), imageUrl(id, 1)]);
}

/** Both photos of every home exercise that has them. */
export function homePhotoUrls(): string[] {
  const ids = home.exercises.flatMap((e) => e.levels.map((l) => l.datasetId)).filter((id): id is string => id !== undefined);
  return [...new Set(ids)].flatMap((id) => [imageUrl(id, 0), imageUrl(id, 1)]);
}

/** Has the service worker fetch the plan's photos that are not on the phone yet. */
export async function savePlanPhotos(urls: string[]) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  (await navigator.serviceWorker.ready).active?.postMessage({ type: 'photos', urls });
}

export async function countSavedPhotos(urls: string[]): Promise<number> {
  if (!('caches' in window)) return 0;
  try {
    if (!(await caches.has('rep-coach-photos'))) return 0;
    const cache = await caches.open('rep-coach-photos');
    const hits = await Promise.all(urls.map((u) => cache.match(u)));
    return hits.filter(Boolean).length;
  } catch {
    return 0;
  }
}

/** Whether the app itself is saved for use without internet. */
export function isOfflineReady(): boolean {
  return 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null;
}
