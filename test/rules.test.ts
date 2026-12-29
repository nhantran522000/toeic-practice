import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, computeProgress, dailyPlan, dayOf } from '../lib/rules.ts';
import type { AnswerEvent, DraftEvent, LogEvent, Part, SubmitEvent } from '../lib/types.ts';

const at = (day: number, hour = 9) => new Date(2027, 0, day, hour).getTime();
let next = 0;
const answer = (day: number, correct: boolean, extra: Partial<AnswerEvent> = {}): AnswerEvent => ({ id: `e${++next}`, t: at(day), type: 'answer', device: 'd', kind: 'k', choice: 0, attempt: `a${next}`, question: 't1-101', part: 5, correct, seconds: 10, mode: 'similar', ...extra });
const submit = (attempt: string): SubmitEvent => ({ id: `submit-${attempt}`, t: at(1), type: 'submit', device: 'd', attempt, test: 't1', part: 5, correct: 0, total: 1, seconds: 1 });
const state = (...events: LogEvent[]) => computeProgress(events).skills['grammar|k'];

const miss = (day: number, extra: Partial<AnswerEvent> = {}) => answer(day, false, { mode: 'steps', ...extra });
const fresh = (day: number, correct = true, extra: Partial<AnswerEvent> = {}) => answer(day, correct, { mode: 'similar', skill: 'grammar|k', question: `t9-${++next}`, ...extra });
const round = (day: number, extra: Partial<AnswerEvent> = {}) => [fresh(day, true, extra), fresh(day, true, extra)];

test('a missed kind is due the next day and mastered after three rounds of two fresh questions', () => {
  const log = [miss(1), ...round(2), ...round(5), ...round(12)];
  assert.deepEqual(state(log[0]), { level: 0, streak: 0, due: '2027-01-02', misses: 1, mastered: false });
  assert.deepEqual([state(...log.slice(0, 2)).streak, state(...log.slice(0, 2)).due], [1, '2027-01-02']);
  assert.equal(state(...log.slice(0, 3)).due, '2027-01-05');
  assert.equal(state(...log.slice(0, 5)).due, '2027-01-12');
  assert.equal(state(...log).mastered, true);
  assert.deepEqual([computeProgress(log.slice(0, 5)).openMisses, computeProgress(log).openMisses], [{ 't1-101': 'grammar|k' }, {}]);
});
test('repeating the missed question itself never counts', () => {
  for (const mode of ['review', 'retry', 'steps', 'exam'] as const) assert.deepEqual([state(miss(1), answer(2, true, { mode })).level, state(miss(1), answer(2, true, { mode })).streak], [0, 0]);
});
test('a miss on a fresh question starts the kind over, even after mastery', () => {
  assert.deepEqual(state(miss(1), ...round(2), fresh(5), fresh(5, false)), { level: 0, streak: 0, due: '2027-01-06', misses: 2, mastered: false });
  assert.equal(state(miss(1), ...round(2), ...round(5), ...round(12), miss(20)).due, '2027-01-21');
  assert.equal(state(fresh(1)), undefined);
});
test('extra answers before the due day do not count', () => {
  assert.equal(state(miss(1), fresh(1), fresh(1)).streak, 0);
  assert.deepEqual([state(miss(1), ...round(2), ...round(2)).level, state(miss(1), ...round(2), ...round(2)).streak], [1, 0]);
});
test('Part 5 questions in the last round must be fast; other parts are not timed', () => {
  const slow = state(miss(1), ...round(2), ...round(5), fresh(12, true, { seconds: 31 }));
  assert.deepEqual([slow.mastered, slow.due], [false, '2027-01-19']);
  const reading: Partial<AnswerEvent> = { part: 7, skill: 'reading|k', seconds: 90 };
  assert.equal(computeProgress([miss(1, { part: 7 }), ...round(2, reading), ...round(5, reading), ...round(12, reading)]).skills['reading|k'].mastered, true);
});
test('Parts 5 and 6 share skills; evidence searches change nothing but are remembered as seen', () => {
  const progress = computeProgress([miss(1), miss(1, { part: 6, question: 't1-131' }), answer(1, false, { mode: 'find', part: 7, question: 't2-150' })]);
  assert.deepEqual(Object.keys(progress.skills), ['grammar|k']);
  assert.ok(progress.seen.has('t2-150'));
});
test('the daily plan is limited, takes the oldest kinds first, and finishes started rounds', () => {
  const misses = Array.from({ length: 12 }, (_, i) => miss(i < 11 ? 2 : 1, { kind: `k${i}`, question: `t1-${101 + i}` })), today = '2027-01-03';
  const plan = dailyPlan(computeProgress(misses), misses, today);
  assert.deepEqual([plan.total, plan.rounds.length, plan.waiting, plan.rounds[0].skill], [20, 10, 2, 'grammar|k11']);
  const later = [...misses, fresh(3, true, { skill: 'grammar|k11' })];
  assert.deepEqual([dailyPlan(computeProgress(later), later, today).rounds[0], dailyPlan(computeProgress(later), later, today).total], [{ skill: 'grammar|k11', count: 1 }, 19]);
  assert.equal(dailyPlan(computeProgress(misses), misses, '2027-01-01').total, 0);
});
test('the daily plan alternates grammar and reading', () => {
  const misses = ['a', 'b', 'c'].flatMap((kind, i) => [miss(1, { kind, question: `t1-${101 + i}` }), ...(i ? [] : [miss(1, { kind, part: 7, question: 't1-150' })])]);
  assert.deepEqual(dailyPlan(computeProgress(misses), misses, '2027-01-02').rounds.map((x) => x.skill), ['grammar|a', 'reading|a', 'grammar|b', 'grammar|c']);
});
test('arrival order and duplicates do not change the result', () => {
  const log = [miss(1), fresh(2), fresh(2, true, { t: at(2, 10) })];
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
  const run = miss(1, { attempt: 'b' });
  assert.deepEqual(computeProgress([run]).tests.t1.parts, {});
  assert.equal(state(run).due, '2027-01-02');
  assert.equal(computeProgress([run, submit('b')]).tests.t1.parts[5].total, 1);
});
test('drafts disappear once submitted or discarded; dates', () => {
  const draft = (attempt: string, extra: Partial<DraftEvent> = {}): DraftEvent => ({ id: `draft-${attempt}`, t: at(1), type: 'draft', device: 'd', attempt, test: 't1', part: 5, answers: {}, times: {}, position: 0, ...extra });
  const { drafts } = computeProgress([draft('a'), draft('b', { discarded: true }), draft('c'), submit('c')]);
  assert.deepEqual(drafts.map((d) => d.attempt), ['a']);
  assert.deepEqual([addDays('2026-12-31', 1), dayOf(at(3, 23))], ['2027-01-01', '2027-01-03']);
});
