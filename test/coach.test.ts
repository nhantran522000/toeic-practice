import assert from 'node:assert/strict';
import test from 'node:test';
import { freshWork, lastMidnight, mayTry, resultLines } from '../lib/coach.ts';
import type { AnswerEvent, FeedbackEvent, TestEntry } from '../lib/types.ts';

const counts = { 5: 30, 6: 0, 7: 0 };
const index: TestEntry[] = [{ id: 'one', title: 'Sample Test', counts }, { id: 'ex', title: 'Bài 1', counts: { 5: 0, 6: 0, 7: 0 }, exercise: true }];
const answer = (attempt: string, n: number, t: number, extra: Partial<AnswerEvent> & { test?: string } = {}): AnswerEvent => {
  const { test: id = 'one', ...rest } = extra;
  return { id: `${attempt}-${id}-${n}`, t, device: 'd', attempt, type: 'answer', mode: 'exam', question: `${id}-${n}`, part: 5, kind: 'Từ vựng', choice: 0, correct: false, seconds: 9, ...rest };
};
const feedback = (t: number, extra: Partial<FeedbackEvent> = {}): FeedbackEvent => ({ id: `f-${t}`, t, device: 'server', attempt: 'feedback', type: 'feedback', text: `Nhận xét ${t}`, ...extra });
const names = (events: Parameters<typeof freshWork>[0], before = 1000) => freshWork(events, index, before).map((w) => w.attempt);

test('work is new until a feedback names it', () => {
  const log = [answer('b', 101, 20), answer('a', 101, 10), answer('a', 102, 10)];
  assert.deepEqual(names(log), ['a', 'b']);
  assert.deepEqual(names([...log, feedback(30, { attempts: ['a'] })]), ['b']);
  assert.deepEqual(names([answer('a', 101, 10, { mode: 'easy' }), answer('b', 101, 10, { mode: 'find' })]), []);
});

test('feedback without a list covers everything before it', () => {
  assert.deepEqual(names([answer('a', 101, 90), feedback(100), answer('b', 101, 110)]), ['b']);
});

test('work that arrives late is still new', () => {
  assert.deepEqual(names([feedback(100, { attempts: ['other'] }), answer('late', 101, 50)]), ['late']);
});

test('work after midnight waits for the next night', () => {
  const log = [answer('a', 101, 200), answer('b', 101, 250)];
  assert.deepEqual(names(log, 200), []);
  assert.deepEqual(names(log, 300), ['a', 'b']);
  const night = new Date(2027, 0, 2, 3, 15).getTime();
  assert.equal(lastMidnight(night), new Date(2027, 0, 2).getTime());
});

test('titles', () => {
  const log = [
    answer('a', 101, 1), answer('b', 101, 2, { test: 'ex', mode: 'practice' }), answer('d', 101, 4, { test: 'gone' }),
    answer('c', 101, 3, { mode: 'practice' }), answer('c', 102, 3, { mode: 'practice', test: 'gone' }), answer('e', 101, 5, { mode: 'practice' }),
  ];
  assert.deepEqual(freshWork(log, index, 1000).map((w) => w.title), ['Sample Test', 'Bài 1', 'Luyện tập', 'gone', 'Luyện tập']);
});

test('result lines', () => {
  const log = [answer('a', 101, 1, { correct: true }), answer('a', 102, 1), answer('a', 103, 1, { choice: null }), answer('b', 101, 2, { mode: 'practice', correct: true }), answer('c', 102, 3, { mode: 'practice' })];
  assert.equal(resultLines(freshWork(log, index, 1000)), 'Sample Test: đúng 1/3, sai 1, bỏ trống 1.\nLuyện tập: đúng 1/2, sai 1, bỏ trống 0.');
});

test('three tries a night, an hour apart', () => {
  const now = new Date(2027, 0, 2, 3).getTime(), ago = (minutes: number) => now - minutes * 60e3;
  assert.equal(mayTry([], now), true);
  assert.equal(mayTry([ago(59)], now), false);
  assert.equal(mayTry([ago(60)], now), true);
  assert.equal(mayTry([ago(170), ago(120), ago(61)], now), false);
  assert.equal(mayTry([ago(400), ago(300), ago(200)], now), true);
});
