// Keeps the shop page on the phone so it opens with no signal. The server fills in the two values below.
const CACHE = 'shop-' + '%VERSION%';
const SHELL = '%SHELL%';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // Exact matches only: the operator pages ask for "?staff" copies and always get the live files.
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.search || !SHELL.includes(u.pathname)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(u.pathname)).then((r) => r || fetch(e.request)));
});
