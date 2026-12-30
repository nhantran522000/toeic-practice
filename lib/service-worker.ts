import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { testsDir } from './test-bank.ts';

/** Files under `dir` as [url, absolute path], sorted by url. */
function listFiles(dir: string, prefix: string): [string, string][] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !f.name.startsWith('.'))
    .map((f): [string, string] => {
      const file = path.join(f.parentPath, f.name);
      return [prefix + path.relative(dir, file).split(path.sep).join('/'), file];
    })
    .sort(([a], [b]) => (a < b ? -1 : 1));
}
const hash = (files: [string, string][]) => files.reduce((h, [url, file]) => h.update(url).update(fs.readFileSync(file)), crypto.createHash('sha256')).digest('hex').slice(0, 12);

/**
 * The worker's source. Cache names contain content hashes, so a new build or a changed
 * question bank changes this file, which is how browsers notice an update.
 */
export function serviceWorkerSource(root: string): string {
  const shell = [...listFiles(path.join(root, '.next/static'), '/_next/static/'), ...listFiles(path.join(root, 'public'), '/')];
  return `const SHELL = ${JSON.stringify(['/', ...shell.map(([url]) => url)])};
const SHELL_CACHE = 'shell-${hash(shell)}', TESTS_CACHE = 'tests-${hash(listFiles(testsDir(root), '/tests/').filter(([url]) => url.endsWith('.json')))}';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE)
    .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== SHELL_CACHE && key !== TESTS_CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || /^\\/(api|media)\\//.test(url.pathname) || (request.mode === 'navigate' && url.pathname !== '/')) return;
  event.respondWith((async () => {
    const isTest = url.pathname.startsWith('/tests/');
    const cache = await caches.open(isTest ? TESTS_CACHE : SHELL_CACHE), key = url.pathname;
    const hit = await cache.match(key, { ignoreVary: true });
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok && isTest) await cache.put(key, response.clone());
    return response;
  })());
});
`;
}
