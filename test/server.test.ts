import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GET as readEvents, POST as saveEvents } from '../app/api/events/route.ts';
import { GET as readMedia } from '../app/media/[test]/[file]/route.ts';
import { GET as readTest } from '../app/tests/[file]/route.ts';
import { openEventLog } from '../lib/event-log.ts';
import { serviceWorkerSource } from '../lib/service-worker.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'server-')), file = (...parts: string[]) => path.join(dir, ...parts);
for (const d of ['data/backups', 'tests', 'app/.next/static/chunks', 'app/public', 'tests/media/t']) fs.mkdirSync(file(d), { recursive: true });
fs.writeFileSync(file('tests/index.json'), '[]');
fs.writeFileSync(file('secret.json'), '{}');
fs.writeFileSync(file('data/backups/other.txt'), '');
for (let i = 1; i <= 20; i++) fs.writeFileSync(file(`data/backups/log-2025-01-${String(i).padStart(2, '0')}.sqlite`), '');
Object.assign(process.env, { DATA_DIR: file('data'), TESTS_DIR: file('tests') });

const post = (body: unknown, type = 'application/json') => saveEvents(new Request('http://localhost/api/events', { method: 'POST', headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
const read = async (after = 0) => (await readEvents(new Request(`http://localhost/api/events?after=${after}`))).json();
const answer = (id: string) => ({ id, t: 1, type: 'answer', attempt: 'a', question: 't-101', correct: true, seconds: 3 });

test('duplicates are ignored, and bad events are rejected without losing good ones', async () => {
  assert.equal((await (await post([answer('1'), answer('2')])).json()).saved, 2);
  const res = await (await post([answer('2'), { id: 'x' }, null, answer('3')])).json();
  assert.deepEqual([res.saved, res.rejected], [1, ['x', null]]);
  const all = await read();
  assert.deepEqual(all.events.map((e: { id: string }) => e.id), ['1', '2', '3']);
  assert.deepEqual((await read(all.cursor)).events, []);
});
test('only a newer draft replaces a draft, and it is sent to other devices again', async () => {
  const draft = (t: number, note: string) => ({ id: 'draft-a', t, type: 'draft', attempt: 'a', note }), { cursor } = await read();
  for (const d of [draft(5, 'old'), draft(9, 'new'), draft(7, 'late')]) await post([d]);
  assert.deepEqual((await read(cursor)).events.map((e: { note: string }) => e.note), ['new']);
});
test('malformed requests are refused', async () => {
  assert.deepEqual([(await post('[')).status, (await post({})).status, (await post([], 'text/plain')).status], [400, 400, 415]);
});
test('only test files are served', async () => {
  const status = async (name: string) => (await readTest(new Request('http://localhost/'), { params: Promise.resolve({ file: name }) })).status;
  assert.deepEqual(await Promise.all(['index.json', 'none.json', '../secret.json', 'index'].map(status)), [200, 404, 404, 404]);
});
test('recordings are served whole or in ranges, and nothing else is', async () => {
  fs.writeFileSync(file('tests/media/t/1.mp3'), '0123456789');
  const media = (name: string, range?: string, id = 't') => readMedia(new Request('http://localhost/', { headers: range ? { range } : {} }), { params: Promise.resolve({ test: id, file: name }) });
  const whole = await media('1.mp3'), text = async (range: string) => { const r = await media('1.mp3', range); return [r.status, await r.text(), r.headers.get('content-range')]; };
  assert.deepEqual([whole.status, whole.headers.get('content-type'), await whole.text()], [200, 'audio/mpeg', '0123456789']);
  assert.deepEqual(await text('bytes=0-1'), [206, '01', 'bytes 0-1/10']);
  assert.deepEqual(await text('bytes=7-'), [206, '789', 'bytes 7-9/10']);
  assert.deepEqual(await text('bytes=-2'), [206, '89', 'bytes 8-9/10']);
  assert.deepEqual(await text('bytes=10-'), [416, '', 'bytes */10']);
  assert.deepEqual(await Promise.all([media('2.mp3'), media('../../index.json'), media('index.json', undefined, '..')].map(async (r) => (await r).status)), [404, 404, 404]);
});
test('the service worker lists every file, and changes with any of them', () => {
  const css = file('app/.next/static/chunks/a.css'), source = () => serviceWorkerSource(file('app'));
  fs.writeFileSync(css, 'a');
  fs.writeFileSync(file('app/public/icon.png'), '');
  const first = source();
  assert.match(first, /SHELL = \["\/","\/_next\/static\/chunks\/a\.css","\/icon\.png"\]/);
  assert.equal(source(), first);
  fs.writeFileSync(css, 'b');
  const second = source();
  assert.notEqual(second, first);
  fs.writeFileSync(file('tests/index.json'), '[ ]');
  assert.notEqual(source(), second);
  assert.doesNotThrow(() => new Function(second));
});
test('data survives a restart; 14 backups are kept and other files are left alone', async () => {
  const log = openEventLog(file('data/log.sqlite'));
  assert.deepEqual(log.read(0), await read());
  log.close();
  const files = fs.readdirSync(file('data/backups'));
  assert.equal(files.filter((f) => f.endsWith('.sqlite')).length, 14);
  assert.ok(files.includes('other.txt') && files.includes(`log-${new Date().toISOString().slice(0, 10)}.sqlite`));
});
