import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GET as readEvents, POST as saveEvents } from '../app/api/events/route.ts';
import { GET as readMedia } from '../app/media/[test]/[file]/route.ts';
import { GET as readTest } from '../app/tests/[file]/route.ts';
import { GET as readProviders } from '../app/api/providers/route.ts';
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
let learner = '', friend = '';

fs.writeFileSync(file('data/google.json'), JSON.stringify({ web: { client_id: 'client', client_secret: 'hidden' } }));

test('without an account nothing can be read or written', async () => {
  const none = new Request(URL_), params = <T>(value: T) => ({ params: Promise.resolve(value) });
  const all = [readEvents(none), post([]), readTest(none, params({ file: 'index.json' })), readMedia(none, params({ test: 't', file: '1.mp3' })), readRecording(none, params({ id: 'recording-1' })), saveRecording(new Request(URL_, { method: 'PUT' }), params({ id: 'recording-1' }))];
  assert.deepEqual((await Promise.all(all)).map((r) => r.status), [401, 401, 401, 401, 401, 401]);
});
test('anyone can sign up, and starts empty', async () => {
  const signUp = async (email: string, password: string) => (await call('sign-up/email', '', { name: 'X', email, password })).status;
  assert.deepEqual([await signUp('a@example.com', 'short'), await signUp('a@example.com', 'long enough'), await signUp('b@example.com', 'long enough'), await signUp('a@example.com', 'another one')], [400, 200, 200, 422]);
  assert.equal((await signIn('a@example.com', 'wrong password')).status, 401);
  learner = (await signIn('a@example.com', 'long enough')).cookie;
  friend = (await signIn('b@example.com', 'long enough')).cookie;
  assert.deepEqual([(await read()).events, (await read(0, friend)).events], [[], []]);
});
test('Google is offered when the server has a client, and returns to this address', async () => {
  assert.deepEqual(await (await readProviders()).json(), { google: true });
  const { url } = await (await call('sign-in/social', '', { provider: 'google', callbackURL: '/' })).json(), to = new URL(url);
  assert.deepEqual([to.host, to.searchParams.get('client_id'), to.searchParams.get('redirect_uri')], ['accounts.google.com', 'client', `${URL_}/api/auth/callback/google`]);
  assert.doesNotMatch(url, /hidden/);
});
test('accounts never see each other', async () => {
  assert.deepEqual((await read(0, friend)).events, []);
  await post([answer('same id')], undefined, friend);
  assert.equal((await (await post([answer('same id')])).json()).saved, 1);
  assert.equal((await read(0, friend)).events.length, 1);
  start = (await read()).cursor;

  const recording = (id: string, cookie: string, method = 'GET', body?: string, type = 'audio/webm;codecs=opus') => (method === 'PUT' ? saveRecording : readRecording)(new Request(URL_, { method, headers: { cookie, ...(body && { 'content-type': type }) }, body }), { params: Promise.resolve({ id }) });
  assert.equal((await recording('recording-1', friend, 'PUT', 'sound')).status, 200);
  assert.equal(await (await recording('recording-1', friend)).text(), 'sound');
  assert.deepEqual([(await recording('recording-1', learner)).status, (await recording('recording-2', learner, 'PUT', 'x', 'text/html')).status, (await recording('../../secret', learner, 'PUT', 'x')).status], [404, 400, 400]);
  assert.equal((await recording('recording-3', learner, 'PUT', 'x'.repeat((20 << 20) + 1))).status, 413);

  // A device that holds one account's data, while the browser is signed in to another.
  const id = (await (await accounts()).auth.api.getSession({ headers: new Headers({ cookie: friend }) }))!.user.id, as = async (cookie: string) => (await readEvents(new Request(`${URL_}/api/events`, { headers: { cookie, 'x-account': id } }))).status;
  assert.deepEqual([await as(friend), await as(learner)], [200, 401]);
});
test('browsers cannot write grades or feedback', async () => {
  const res = await (await post([{ id: 'g', t: 1, type: 'grade', attempt: 'a', response: 'r', score: 3, max: 3, passed: true, comment: '' }, { id: 'f', t: 1, type: 'feedback', attempt: 'a', text: 'x' }])).json();
  assert.deepEqual(res.rejected, ['g', 'f']);
});
let start = 0;
const post = (body: unknown, type = 'application/json', cookie = learner) => saveEvents(new Request('http://localhost/api/events', { method: 'POST', headers: { 'content-type': type, cookie }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
const read = async (after = start, cookie = learner) => (await readEvents(new Request(`http://localhost/api/events?after=${after}`, { headers: { cookie } }))).json();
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
  const status = async (name: string) => (await readTest(new Request('http://localhost/', { headers: { cookie: learner } }), { params: Promise.resolve({ file: name }) })).status;
  assert.deepEqual(await Promise.all(['index.json', 'none.json', '../secret.json', 'index'].map(status)), [200, 404, 404, 404]);
});
test('recordings are served whole or in ranges, and nothing else is', async () => {
  fs.writeFileSync(file('tests/media/t/1.mp3'), '0123456789');
  const media = (name: string, range?: string, id = 't') => readMedia(new Request('http://localhost/', { headers: { cookie: learner, ...(range && { range }) } }), { params: Promise.resolve({ test: id, file: name }) });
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
  const id = (await (await accounts()).auth.api.getSession({ headers: new Headers({ cookie: learner }) }))!.user.id;
  assert.deepEqual(log.read(id, 0), await read(0));
  log.close();
  const files = fs.readdirSync(file('data/backups'));
  assert.equal(files.filter((f) => f.startsWith('log-')).length, 14);
  assert.ok(files.includes('other.txt') && files.includes(`log-${new Date().toISOString().slice(0, 10)}.sqlite`));
});
