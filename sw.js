/* Hand-written service worker (plan T11, spec AC-15/AC-17).
 * - Caches only this build's app shell, under a per-build cache name.
 * - Never touches cross-origin traffic (Firestore, googleapis.com): those requests are not intercepted.
 * - Update flow: a new build installs and waits; the page offers "Reload" and posts SKIP_WAITING. */
const BUILD_ID = 'mxgxrdmy-2c';
const CACHE = 'shell-' + BUILD_ID;
const ASSETS = ["./","assets/index-DjrSlr0S.js","assets/firestoreStore-DlroI4b4.js","assets/index-Brt7PI81.css","manifest.webmanifest","frame-guard.css","icon-192.png","icon-512.png","icon.svg"];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never cache or proxy Firestore or any other host
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return;
  if (req.mode === 'navigate') {
    // App shell: the cached index for the scope root, ignoring any query string. ignoreVary: module
    // scripts are requested with an Origin header that the precache request didn't send.
    event.respondWith(caches.match(scope.href, { cacheName: CACHE, ignoreVary: true }).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req)));
});
