// Service worker: lets the installed app open offline and keeps the 4 MB
// dictionary on the device instead of re-checking it with the server.
//
// Strategies (same-origin GETs only):
// - Code and pages (index.html, index.js, styles, manifest): network first, so
//   a deploy shows up on the next load; falls back to the cache when offline
//   or when the network takes longer than NETWORK_TIMEOUT_MS.
// - Big libraries that rarely change (dictionary.js, Vue): served from the
//   cache immediately, then refreshed in the background, so an updated
//   dictionary is picked up one load later.
//
// Bump CACHE only to throw away everything cached; normal deploys don't need it.
const CACHE = 'alphafun-v1';
const NETWORK_TIMEOUT_MS = 3000;

const PRECACHE = [
  './',
  'index.js',
  'dictionary.js',
  'manifest.webmanifest',
  'assets/styles.css',
  'assets/vue.global.prod.js',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/maskable-512.png',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/favicon-32.png',
];

const CACHE_FIRST = ['dictionary.js', 'assets/vue.global.prod.js'];

self.addEventListener('install', (event) => {
  // The page registers us after it has finished loading, so these requests are
  // normally answered from the browser's HTTP cache rather than downloaded again.
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isCacheFirst = CACHE_FIRST.some((p) => url.pathname.endsWith('/' + p));
  event.respondWith(isCacheFirst ? staleWhileRevalidate(event) : networkFirst(request));
});

async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  const refresh = fetch(event.request)
    .then((response) => {
      if (response.ok) cache.put(event.request, response.clone());
      return response;
    });
  if (cached) {
    event.waitUntil(refresh.catch(() => {}));
    return cached;
  }
  return refresh;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await withTimeout(fetch(request), NETWORK_TIMEOUT_MS);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true })
      || (request.mode === 'navigate' && await cache.match('./'));
    if (cached) return cached;
    throw err;
  }
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('network timeout')), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}
