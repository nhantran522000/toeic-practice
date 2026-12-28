import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, computeProgress, dayOf, dueQuestions } from '../lib/rules.ts';
import type { AnswerEvent, DraftEvent, LogEvent, Part, SubmitEvent } from '../lib/types.ts';

const at = (day: number, hour = 9) => new Date(2027, 0, day, hour).getTime();
let next = 0;
const answer = (day: number, correct: boolean, extra: Partial<AnswerEvent> = {}): AnswerEvent => ({ id: `e${++next}`, t: at(day), type: 'answer', device: 'd', kind: 'k', choice: 0, attempt: `a${next}`, question: 't1-101', part: 5, correct, seconds: 10, mode: 'review', ...extra });
const submit = (attempt: string): SubmitEvent => ({ id: `submit-${attempt}`, t: at(1), type: 'submit', device: 'd', attempt, test: 't1', part: 5, correct: 0, total: 1, seconds: 1 });
const state = (...events: LogEvent[]) => computeProgress(events).questions['t1-101'];

test('a miss is due the next day and is mastered after three correct reviews on time', () => {
  const log = [answer(1, false), answer(2, true), answer(5, true), answer(12, true)];
  assert.deepEqual(state(log[0]), { level: 0, due: '2027-01-02', misses: 1, mastered: false });
  assert.equal(state(...log.slice(0, 2)).due, '2027-01-05');
  assert.equal(state(...log.slice(0, 3)).due, '2027-01-12');
  assert.equal(state(...log).mastered, true);
});
test('the last Part 5 review must be fast; other parts are not timed', () => {
  const run = (extra: Partial<AnswerEvent>) => state(answer(1, false, extra), answer(2, true, extra), answer(5, true, extra), answer(12, true, extra));
  assert.equal(run({ seconds: 30 }).mastered, true);
  assert.deepEqual([run({ seconds: 31 }).mastered, run({ seconds: 31 }).due], [false, '2027-01-19']);
  assert.equal(run({ part: 7, seconds: 90 }).mastered, true);
});
test('early answers, immediate retries and a second answer on the same day do not count', () => {
  assert.equal(state(answer(1, false), answer(1, true)).level, 0);
  assert.equal(state(answer(1, false), answer(2, true, { mode: 'retry' })).level, 0);
  assert.equal(state(answer(1, false), answer(2, true), answer(2, true, { t: at(2, 20) })).level, 1);
});
test('a new miss starts over, even after mastery; a question never missed is not tracked', () => {
  const s = state(answer(1, false), answer(2, true), answer(5, true), answer(12, true), answer(20, false));
  assert.deepEqual(s, { level: 0, due: '2027-01-21', misses: 2, mastered: false });
  assert.equal(state(answer(1, true)), undefined);
});
test('arrival order and duplicates do not change the result', () => {
  const log = [answer(1, false), answer(2, true), answer(5, true)];
  assert.deepEqual(computeProgress([log[2], log[0], log[1], log[0]]), computeProgress(log));
});
test('scores come from the latest attempt; a test is mastered with 100 answers and no open miss', () => {
  const run = (attempt: string, day: number, wrong: number) => Array.from({ length: 100 }, (_, i) => answer(day, i !== wrong, { id: `${attempt}-${i}`, attempt, question: `t1-${101 + i}`, part: (i < 30 ? 5 : i < 46 ? 6 : 7) as Part, mode: 'exam' }));
  const { t1 } = computeProgress([...run('a', 1, 0), ...run('b', 2, -1)]).tests;
  assert.deepEqual([t1.parts[5].correct, t1.parts[7].total, t1.mastered], [30, 54, false]);
  assert.equal(computeProgress(run('a', 1, -1)).tests.t1.mastered, true);
  assert.equal(computeProgress(run('a', 1, -1).slice(1)).tests.t1.mastered, false);
});
test('an unfinished step-by-step run has no score, but its misses are scheduled', () => {
  const miss = answer(1, false, { attempt: 'b', mode: 'steps' });
  assert.deepEqual(computeProgress([miss]).tests.t1.parts, {});
  assert.equal(state(miss).due, '2027-01-02');
  assert.equal(computeProgress([miss, submit('b')]).tests.t1.parts[5].total, 1);
});
test('drafts disappear once submitted or discarded; due list and dates', () => {
  const draft = (attempt: string, extra: Partial<DraftEvent> = {}): DraftEvent => ({ id: `draft-${attempt}`, t: at(1), type: 'draft', device: 'd', attempt, test: 't1', part: 5, answers: {}, times: {}, position: 0, ...extra });
  const { drafts } = computeProgress([draft('a'), draft('b', { discarded: true }), draft('c'), submit('c')]);
  assert.deepEqual(drafts.map((d) => d.attempt), ['a']);
  const progress = computeProgress([answer(1, false)]);
  assert.deepEqual([dueQuestions(progress, '2027-01-01'), dueQuestions(progress, '2027-01-02')], [[], ['t1-101']]);
  assert.deepEqual([addDays('2026-12-31', 1), dayOf(at(3, 23))], ['2027-01-01', '2027-01-03']);
});
