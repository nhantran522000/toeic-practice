// server.js fills in the file list and the content hashes when it starts.
const SHELL = __SHELL__, SHELL_CACHE = 'shell-__SHELL_HASH__', TESTS_CACHE = 'tests-__TESTS_HASH__';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== SHELL_CACHE && key !== TESTS_CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith((async () => {
    const isTest = url.pathname.startsWith('/tests/');
    const cache = await caches.open(isTest ? TESTS_CACHE : SHELL_CACHE), key = request.mode === 'navigate' ? '/' : url.pathname;
    const hit = await cache.match(key);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok && isTest) await cache.put(key, response.clone());
    return response;
  })());
});
