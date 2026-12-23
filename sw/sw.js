// Offline support (spec 1). The build fills in the version and the file list (see vite.config.ts).
//   rep-coach-app-<version>: the app itself, saved in full before a new version takes over
//   rep-coach-photos:        exercise photos, kept on the phone once seen (never copied into the repo)
//   rep-coach-data:          the exercise library list and Pantry Planner's recipe list
// Other apps live on the same address (github.io), so only caches starting with "rep-coach-" are touched.
const VERSION = '__SW_VERSION__';
const FILES = self.__SW_FILES__;
const APP = `rep-coach-app-${VERSION}`;
const PHOTOS = 'rep-coach-photos';
const DATA = 'rep-coach-data';
const DATASET = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/';

// Pantry Planner publishes its recipes next to this app, on the same address.
const RECIPES = new URL('../pantry-planner/meals.json', self.registration.scope).href;

const at = (path) => new URL(path, self.registration.scope).href;

/** Saves every app file that is not there yet. */
async function fillApp() {
  const cache = await caches.open(APP);
  const missing = [];
  for (const f of FILES) if (!(await cache.match(at(f)))) missing.push(new Request(at(f), { cache: 'reload' }));
  if (missing.length) await cache.addAll(missing);
}

self.addEventListener('install', (event) => event.waitUntil(fillApp()));

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rep-coach-app-') && k !== APP).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data ?? {};
  if (data.type === 'update') void self.skipWaiting();
  // Another app on this address may have cleared the caches: put back what is missing.
  if (data.type === 'repair') event.waitUntil(fillApp().catch(() => {}));
  if (data.type === 'photos' && Array.isArray(data.urls)) event.waitUntil(savePhotos(data.urls));
});

/** One at a time, stopping at the first problem; the rest follow the next time the app opens. */
async function savePhotos(urls) {
  try {
    for (const url of urls) {
      if (typeof url !== 'string' || !url.startsWith(`${DATASET}exercises/`)) continue;
      const res = await photo(url);
      if (!res.ok) return;
    }
  } catch {
    // Offline.
  }
}

async function photo(url) {
  const cache = await caches.open(PHOTOS);
  const hit = await cache.match(url);
  if (hit) return hit;
  // Asked for with CORS so the phone stores the real size and a failed download is never kept.
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) await cache.put(url, res.clone());
  return res;
}

async function library(url, event) {
  const cache = await caches.open(DATA);
  const hit = await cache.match(url);
  const fresh = fetch(url, { mode: 'cors', credentials: 'omit' }).then(async (res) => {
    if (res.ok) await cache.put(url, res.clone());
    return res;
  });
  if (!hit) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return hit;
}

async function appFile(req, key) {
  const cache = await caches.open(APP);
  const hit = await cache.match(key, { ignoreSearch: true });
  return hit ?? fetch(req);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = req.url.split('#')[0];
  if (url.startsWith(`${DATASET}exercises/`)) event.respondWith(photo(url));
  else if (url === `${DATASET}dist/exercises.json` || url === RECIPES) event.respondWith(library(url, event));
  else if (url.startsWith(self.registration.scope)) event.respondWith(appFile(req, req.mode === 'navigate' ? at('index.html') : url));
});
