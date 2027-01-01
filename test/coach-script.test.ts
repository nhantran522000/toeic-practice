import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { beforeEach } from 'node:test';
import { questionFinder } from '../lib/account-log.ts';
import { freshWork } from '../lib/coach.ts';
import { openEventLog } from '../lib/event-log.ts';
import type { AnswerEvent, FeedbackEvent, LogEvent } from '../lib/types.ts';
import { night, review } from '../scripts/coach.ts';

const GOOD = 'Câu 101 chọn nhanh.\nViệc tiếp theo: Luyện đề > Luyện tập', NOW = new Date(2027, 0, 2, 0, 1).getTime(), models = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
let dir = '';
const withLog = <T>(action: (log: ReturnType<typeof openEventLog>) => T) => { const log = openEventLog(path.join(dir, 'log.sqlite')); try { return action(log); } finally { log.close(); } };
const events = (user = 'u1') => withLog((log) => log.read(user, 0).events as LogEvent[]), feedback = (user?: string) => events(user).filter((e): e is FeedbackEvent => e.type === 'feedback');
const handIn = (attempt: string, t: number, user = 'u1') => withLog((log) => log.append(user, [101, 102].map((n): AnswerEvent => ({ id: `${attempt}-${n}`, t, device: 'd', attempt, type: 'answer', mode: 'exam', question: `sample-1-${n}`, part: 5, kind: 'Từ loại', choice: 1, correct: n === 101, seconds: 9 }))));
const addAccount = (id: string, name: string, email: string) => { const db = new DatabaseSync(path.join(dir, 'accounts.sqlite')); db.exec('CREATE TABLE IF NOT EXISTS user(id, name, email, createdAt)'); db.prepare('INSERT INTO user VALUES(?, ?, ?, ?)').run(id, name, email, id); db.close(); };
const options = { before: NOW, now: NOW, models, save: true, request: async () => GOOD };

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coach-'));
  Object.assign(process.env, { DATA_DIR: dir, TESTS_DIR: path.join(import.meta.dirname, '../sample') });
  addAccount('u1', 'Quilla Zorn', 'quilla@example.com');
  handIn('first', NOW - 1000);
});

test('saves one feedback for new work, and none the second time', async () => {
  const saved = await review(options);
  assert.equal(saved?.text, `Sample Test 1: đúng 1/2, sai 1, bỏ trống 0.\n\n${GOOD}`);
  const [{ text, attempts, model, device }, ...rest] = feedback();
  assert.deepEqual([text, attempts, model, device, rest], [saved?.text, ['first'], 'A', 'server', []]);
  assert.equal(await review({ ...options, request: () => assert.fail('asked again') }), null);
  assert.equal(feedback().length, 1);
});

test('a trial saves nothing, and falls back on the newest work', async () => {
  await review(options);
  assert.ok((await review({ ...options, save: false }))?.text.includes(GOOD));
  assert.equal(feedback().length, 1);
});

test('nothing is saved when every model fails', async () => {
  await assert.rejects(review({ ...options, request: async () => { throw new Error('down'); } }), /A: down\nB: down/);
  assert.equal(feedback().length, 0);
  assert.equal((await review(options))?.model, 'A');
});

test('work handed in while the model is thinking is kept for the next night', async () => {
  await review({ ...options, request: async () => { handIn('second', NOW - 500); return GOOD; } });
  assert.deepEqual(feedback()[0].attempts, ['first']);
  assert.deepEqual(freshWork(events(), [], NOW + 864e5).map((w) => w.attempt), ['second']);
});

test('the prompt has no name or email', async () => {
  let sent = '';
  await review({ ...options, request: async (_, prompt) => { sent = prompt.system + prompt.user; return GOOD; } });
  assert.ok(sent.includes('sample-1-102') && !/quilla|zorn|example\.com/i.test(sent));
});

test('with two accounts it writes only for the chosen one', async () => {
  addAccount('u2', 'Other', 'other@example.com');
  handIn('theirs', NOW - 1000, 'u2');
  await assert.rejects(review(options), /which account/);
  await review({ ...options, email: 'quilla@example.com' });
  assert.deepEqual([feedback('u1').length, feedback('u2').length], [1, 0]);
});

test('a bad night is tried three times and reported once', async () => {
  const state = { failures: [], last: '' }, said: string[] = [];
  let tries = 0;
  const fail = async () => { tries++; throw new Error('down'); };
  for (let minute = 0; minute < 300; minute += 5) await night(state, NOW + minute * 60e3, fail, (line) => said.push(line));
  assert.deepEqual([tries, said], [3, ['down']]);
  await night(state, NOW + 864e5, async () => ({ text: GOOD, model: 'B', failed: ['A: down'] }), (line) => said.push(line));
  assert.deepEqual(said.slice(1), ['Saved feedback by B. Skipped: A: down']);
});

test('the finder gives the words of a recording', () => {
  const find = questionFinder(), bank = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../sample/listening.json'), 'utf8'));
  const two = bank[0].questions.find((q: { part: number }) => q.part === 2), talk = bank[0].talks[0];
  assert.equal(find(`${bank[0].id}-${two.n}`)?.spoken, [two.question, ...two.lines.map((l: string, i: number) => `${'ABCD'[i]}. ${l}`)].join('\n'));
  assert.equal(find(`${bank[0].id}-${talk.questions[0].n}`)?.spoken, talk.lines.map((l: [number, number, string]) => l[2]).join('\n'));
  assert.equal(find('sample-1-101')?.spoken, undefined);
});
