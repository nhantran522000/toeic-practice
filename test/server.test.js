import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../server.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'server-')), webDir = path.join(dir, 'web'), testsDir = path.join(dir, 'tests'), backupDir = path.join(dir, 'backups');
for (const d of [webDir, testsDir, backupDir]) fs.mkdirSync(d);
fs.writeFileSync(path.join(webDir, 'index.html'), 'hello');
fs.writeFileSync(path.join(webDir, 'sw.js'), 'const A=__SHELL__,B="__SHELL_HASH__",C="__TESTS_HASH__"');
fs.writeFileSync(path.join(testsDir, 'index.json'), '[]');
fs.writeFileSync(path.join(dir, 'secret.txt'), 'x');
fs.writeFileSync(path.join(backupDir, 'other.txt'), '');
for (let i = 1; i <= 20; i++) fs.writeFileSync(path.join(backupDir, `log-2025-01-${String(i).padStart(2, '0')}.sqlite`), '');

let server, base;
const start = () => new Promise((resolve) => {
  server = createServer({ dbFile: path.join(dir, 'log.sqlite'), webDir, testsDir, backupDir }).listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); });
});
const stop = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
const post = (body, type = 'application/json') => fetch(`${base}/api/events`, { method: 'POST', headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const read = async (after = 0) => (await fetch(`${base}/api/events?after=${after}`)).json();
const answer = (id) => ({ id, t: 1, type: 'answer', attempt: 'a', question: 't-101', correct: true, seconds: 3 });

test.before(start);
test.after(stop);

test('duplicates are ignored, and bad events are rejected without losing good ones', async () => {
  assert.equal((await (await post([answer('1'), answer('2')])).json()).saved, 2);
  const res = await (await post([answer('2'), { id: 'x' }, null, answer('3')])).json();
  assert.deepEqual([res.saved, res.rejected], [1, ['x', null]]);
  const all = await read();
  assert.deepEqual(all.events.map((e) => e.id), ['1', '2', '3']);
  assert.deepEqual((await read(all.cursor)).events, []);
});
test('only a newer draft replaces a draft, and it is sent to other devices again', async () => {
  const draft = (t, note) => ({ id: 'draft-a', t, type: 'draft', attempt: 'a', note }), { cursor } = await read();
  for (const d of [draft(5, 'old'), draft(9, 'new'), draft(7, 'late')]) await post([d]);
  assert.deepEqual((await read(cursor)).events.map((e) => e.note), ['new']);
});
test('malformed requests are refused', async () => {
  assert.deepEqual([(await post('[')).status, (await post({})).status, (await post([], 'text/plain')).status], [400, 400, 415]);
});
test('serves only the app and the tests, with the worker filled in', async () => {
  assert.equal(await (await fetch(base)).text(), 'hello');
  assert.equal((await fetch(`${base}/tests/index.json`)).status, 200);
  const status = await new Promise((resolve) => http.get({ host: '127.0.0.1', port: server.address().port, path: '/../secret.txt' }, (r) => resolve(r.statusCode)));
  assert.equal(status, 404);
  assert.match(await (await fetch(`${base}/sw.js`)).text(), /A=\["\/"\],B="[0-9a-f]{12}",C="[0-9a-f]{12}"/);
  const etag = (await fetch(base)).headers.get('etag');
  assert.equal((await fetch(base, { headers: { 'if-none-match': etag } })).status, 304);
});
test('data survives a restart; 14 backups are kept and other files are left alone', async () => {
  const before = await read();
  await stop();
  await start();
  assert.deepEqual(await read(), before);
  const files = fs.readdirSync(backupDir);
  assert.equal(files.filter((f) => f.endsWith('.sqlite')).length, 14);
  assert.ok(files.includes('other.txt') && files.includes(`log-${new Date().toISOString().slice(0, 10)}.sqlite`));
});
