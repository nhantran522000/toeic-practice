import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { GET as readEvents, POST as saveEvents } from '../app/api/events/route.ts';
import { GET as readMedia } from '../app/media/[test]/[file]/route.ts';
import { GET as readTest } from '../app/tests/[file]/route.ts';
import { POST as setUp, GET as setUpNeeded } from '../app/api/setup/route.ts';
import { GET as readRecording, PUT as saveRecording } from '../app/api/recordings/[id]/route.ts';
import { accounts } from '../lib/auth.ts';
import { openEventLog } from '../lib/event-log.ts';
import { serviceWorkerSource } from '../lib/service-worker.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'server-')), file = (...parts: string[]) => path.join(dir, ...parts);
for (const d of ['data/backups', 'tests', 'app/.next/static/chunks', 'app/public', 'tests/media/t']) fs.mkdirSync(file(d), { recursive: true });
fs.writeFileSync(file('tests/index.json'), '[]');
fs.writeFileSync(file('secret.json'), '{}');
fs.writeFileSync(file('data/backups/other.txt'), '');
for (let i = 1; i <= 20; i++) fs.writeFileSync(file(`data/backups/log-2025-01-${String(i).padStart(2, '0')}.sqlite`), '');
Object.assign(process.env, { DATA_DIR: file('data'), TESTS_DIR: file('tests') });

const URL_ = 'http://localhost', json = { 'content-type': 'application/json' };
const signIn = async (email: string, password: string) => {
  const res = await (await accounts()).auth.handler(new Request(`${URL_}/api/auth/sign-in/email`, { method: 'POST', headers: { ...json, origin: URL_ }, body: JSON.stringify({ email, password }) }));
  return { status: res.status, cookie: res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
};
const call = async (action: string, cookie: string, body: object) => (await accounts()).auth.handler(new Request(`${URL_}/api/auth/${action}`, { method: 'POST', headers: { ...json, origin: URL_, cookie }, body: JSON.stringify(body) }));
const create = (body: object) => setUp(new Request(`${URL_}/api/setup`, { method: 'POST', headers: json, body: JSON.stringify(body) }));
let owner = '', friend = '';

// A log from before there were accounts.
const oldLog = new DatabaseSync(file('data/log.sqlite'));
oldLog.exec('CREATE TABLE events(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, t REAL NOT NULL, type TEXT NOT NULL, body TEXT NOT NULL); CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);');
for (const id of ['old-1', 'old-2']) oldLog.prepare('INSERT INTO events(id, t, type, body) VALUES(?, 1, ?, ?)').run(id, 'round', JSON.stringify({ id, t: 1, type: 'round', attempt: 'a', game: 'duel' }));
oldLog.close();

test('without an account nothing can be read or written', async () => {
  const none = new Request(URL_), params = <T>(value: T) => ({ params: Promise.resolve(value) });
  const all = [readEvents(none), post([]), readTest(none, params({ file: 'index.json' })), readMedia(none, params({ test: 't', file: '1.mp3' })), readRecording(none, params({ id: 'recording-1' })), saveRecording(new Request(URL_, { method: 'PUT' }), params({ id: 'recording-1' }))];
  assert.deepEqual((await Promise.all(all)).map((r) => r.status), [401, 401, 401, 401, 401, 401]);
});
test('the first account becomes the owner and gets the old log; after that nobody can sign up', async () => {
  assert.deepEqual(await (await setUpNeeded()).json(), { needed: true });
  assert.equal((await create({ name: 'A', email: 'a@example.com', password: 'short' })).status, 400);
  assert.equal((await create({ name: 'A', email: 'a@example.com', password: 'long enough' })).status, 200);
  assert.deepEqual(await (await setUpNeeded()).json(), { needed: false });
  assert.equal((await create({ name: 'B', email: 'b@example.com', password: 'long enough' })).status, 403);
  assert.notEqual((await call('sign-up/email', '', { name: 'B', email: 'b@example.com', password: 'long enough' })).status, 200);
  assert.equal((await signIn('a@example.com', 'wrong password')).status, 401);
  owner = (await signIn('a@example.com', 'long enough')).cookie;
  assert.deepEqual((await read()).events.map((e: { id: string }) => e.id), ['old-1', 'old-2']);
  assert.ok(fs.existsSync(file('data/backups/before-accounts.sqlite')));
  start = (await read()).cursor;
});
test('accounts never see each other; the owner can lock one', async () => {
  const made = await call('admin/create-user', owner, { name: 'B', email: 'b@example.com', password: 'long enough', role: 'user' }), { user } = await made.json();
  friend = (await signIn('b@example.com', 'long enough')).cookie;
  assert.deepEqual((await read(0, friend)).events, []);
  await post([answer('same id')], undefined, friend);
  assert.equal((await (await post([answer('same id')])).json()).saved, 1);
  assert.equal((await read(0, friend)).events.length, 1);
  start = (await read()).cursor;
  assert.equal((await call('admin/create-user', friend, { name: 'C', email: 'c@example.com', password: 'long enough' })).status, 403);

  const recording = (id: string, cookie: string, method = 'GET', body?: string, type = 'audio/webm;codecs=opus') => (method === 'PUT' ? saveRecording : readRecording)(new Request(URL_, { method, headers: { cookie, ...(body && { 'content-type': type }) }, body }), { params: Promise.resolve({ id }) });
  assert.equal((await recording('recording-1', friend, 'PUT', 'sound')).status, 200);
  assert.equal(await (await recording('recording-1', friend)).text(), 'sound');
  assert.deepEqual([(await recording('recording-1', owner)).status, (await recording('recording-2', owner, 'PUT', 'x', 'text/html')).status, (await recording('../../secret', owner, 'PUT', 'x')).status], [404, 400, 400]);
  assert.equal((await recording('recording-3', owner, 'PUT', 'x'.repeat((20 << 20) + 1))).status, 413);

  assert.equal((await call('admin/ban-user', owner, { userId: user.id })).status, 200);
  assert.equal((await readEvents(new Request(`${URL_}/api/events`, { headers: { cookie: friend } }))).status, 401);
  assert.equal((await signIn('b@example.com', 'long enough')).status, 403);
});
test('browsers cannot write grades or feedback', async () => {
  const res = await (await post([{ id: 'g', t: 1, type: 'grade', attempt: 'a', response: 'r', score: 3, max: 3, passed: true, comment: '' }, { id: 'f', t: 1, type: 'feedback', attempt: 'a', text: 'x' }])).json();
  assert.deepEqual(res.rejected, ['g', 'f']);
});
let start = 0;
const post = (body: unknown, type = 'application/json', cookie = owner) => saveEvents(new Request('http://localhost/api/events', { method: 'POST', headers: { 'content-type': type, cookie }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
const read = async (after = start, cookie = owner) => (await readEvents(new Request(`http://localhost/api/events?after=${after}`, { headers: { cookie } }))).json();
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
  const status = async (name: string) => (await readTest(new Request('http://localhost/', { headers: { cookie: owner } }), { params: Promise.resolve({ file: name }) })).status;
  assert.deepEqual(await Promise.all(['index.json', 'none.json', '../secret.json', 'index'].map(status)), [200, 404, 404, 404]);
});
test('recordings are served whole or in ranges, and nothing else is', async () => {
  fs.writeFileSync(file('tests/media/t/1.mp3'), '0123456789');
  const media = (name: string, range?: string, id = 't') => readMedia(new Request('http://localhost/', { headers: { cookie: owner, ...(range && { range }) } }), { params: Promise.resolve({ test: id, file: name }) });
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
  const id = (await (await accounts()).auth.api.getSession({ headers: new Headers({ cookie: owner }) }))!.user.id;
  assert.deepEqual(log.read(id, 0), await read(0));
  log.close();
  const files = fs.readdirSync(file('data/backups'));
  assert.equal(files.filter((f) => f.startsWith('log-')).length, 14);
  assert.ok(files.includes('other.txt') && files.includes(`log-${new Date().toISOString().slice(0, 10)}.sqlite`));
});
