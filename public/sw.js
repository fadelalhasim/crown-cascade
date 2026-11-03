// Offline support for the installed game: every file it loads is kept in a
// cache and served from there when there is no connection. Pages try the
// network first (so updates arrive), files come from the cache first.
// Each build registers this worker with its own ?v=<build id>, so every release
// gets a fresh cache; old caches are removed when the new version takes over.
const CACHE = 'crown-cascade-' + (new URL(self.location.href).searchParams.get('v') || 'dev');
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './fonts/lilita-one.woff2', './fonts/lalezar.woff2', './fonts/OFL.txt', './fonts/OFL-LilitaOne.txt'];

const cacheable = (url) => url.origin === location.origin;

// A new version installs in the background and waits: it takes over on the
// next launch (when no page of the old version is open), never mid-game.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('crown-cascade-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page lists the files it loaded before this worker took over; keep them too.
self.addEventListener('message', (e) => {
  const urls = (e.data && e.data.cache) || [];
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(
        urls.map((u) => {
          const url = new URL(u);
          if (!cacheable(url)) return null;
          const req = new Request(u, url.origin === location.origin ? {} : { mode: 'no-cors' });
          return fetch(req).then((r) => (r.ok || r.type === 'opaque' ? c.put(u, r) : null)).catch(() => null);
        }),
      ),
    ),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!cacheable(url)) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return r;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((r) => {
          if (r.ok || r.type === 'opaque') {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return r;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});
