import assert from 'node:assert/strict';
import test from 'node:test';
import { currentFocus, dashboard, dayAfter, dayOf, mistakes, nextRound, openDraft, roundText, solvedParts } from '../lib/progress.ts';
import type { LogEvent, PartId } from '../lib/types.ts';

const DAY = 864e5, START = new Date(2026, 0, 5, 10).getTime(), at = (day: number) => START + day * DAY, today = (day: number) => dayOf(at(day));
let n = 0;
const base = (day: number) => ({ id: `e${++n}`, t: at(day), device: 'd', attempt: 'a' });
const answer = (day: number, correct: boolean, extra: object = {}) => ({ ...base(day), type: 'answer', mode: 'exam', question: 't-101', part: 5, kind: 'Thì (hiện tại)', choice: 0, correct, seconds: 1, ...extra }) as LogEvent;
const reply = (day: number, id: string, extra: object = {}) => ({ ...base(day), id, type: 'response', mode: 'exam', question: 'sw-1-W1', part: 'W1', text: 'A man is reading.', seconds: 1, ...extra }) as LogEvent;
const grade = (day: number, response: string, passed: boolean) => ({ ...base(day), type: 'grade', response, score: passed ? 2 : 1, max: 3, passed, comment: '' }) as LogEvent;

test('right on five different days in a row clears a mistake', () => {
  const log = [answer(0, false), ...[1, 2, 3, 4].map((d) => answer(d, true))];
  assert.equal(mistakes(log, today(5))[0].streak, 4);
  assert.deepEqual(mistakes([...log, answer(5, true)], today(5)), []);
});
test('only one right answer a day counts, and the question rests until tomorrow', () => {
  const log = [answer(0, false), ...Array.from({ length: 5 }, () => answer(1, true))], [open] = mistakes(log, today(1));
  assert.deepEqual([open.streak, open.due], [1, false]);
  assert.equal(mistakes(log, today(2))[0].due, true);
});
test('a right answer rests the question for 1, 3, 7, then 14 days', () => {
  const right = [1, 2, 5, 12], log = [answer(0, false), ...right.map((d) => answer(d, true))];
  for (const [i, next] of [2, 5, 12, 26].entries()) {
    const soFar = log.slice(0, i + 2);
    assert.deepEqual([mistakes(soFar, today(next - 1))[0].due, mistakes(soFar, today(next))[0].due], [false, true]);
  }
  assert.deepEqual(mistakes([...log, answer(26, true)], today(26)), []);
});
test('days are counted across months', () => assert.deepEqual([dayAfter('2026-12-31', 1), dayAfter('2027-02-27', 3)], ['2027-01-01', '2027-03-02']));
test('a miss starts again from zero, also after the mistake was cleared', () => {
  const cleared = [answer(0, false), ...[1, 2, 3, 4, 5].map((d) => answer(d, true))];
  assert.equal(mistakes([...cleared.slice(0, 4), answer(4, false)], today(5))[0].streak, 0);
  assert.equal(mistakes([...cleared, answer(9, false)], today(9)).length, 1);
});
test('a question never missed is not a mistake', () => assert.deepEqual(mistakes([answer(0, true)], today(1)), []));
test('misses from the retired step-by-step mode count; answers given with hints and retired questions do not', () => {
  const log = [answer(0, false, { mode: 'steps' }), answer(0, false, { mode: 'easy', question: 't-102' }), answer(0, false, { mode: 'find', question: 't-150' }), answer(0, false, { mode: 'similar', question: 'extra-3' }),
    { ...base(0), type: 'listen', question: 't-1', part: 1, choice: 0, correct: false, seconds: 1 } as LogEvent];
  assert.deepEqual(mistakes(log, today(1)).map((m) => [m.question, m.kind]).sort(), [['t-1', ''], ['t-101', 'Thì']]);
});
test('a written reply counts once graded, on the day it was written', () => {
  const log = [reply(0, 'r0'), grade(3, 'r0', false), reply(4, 'r1')];
  assert.deepEqual(mistakes([reply(0, 'r0')], today(1)), []);
  assert.deepEqual([mistakes(log, today(5))[0].waiting, mistakes(log, today(5))[0].due], [true, false]);
  const graded = [...log, grade(6, 'r1', true)];
  assert.deepEqual([mistakes(graded, today(4))[0].streak, mistakes(graded, today(4))[0].due, mistakes(graded, today(6))[0].due], [1, false, true]);
});
test('a blank reply is a miss without a grade, but reading aloud is never practised', () => {
  assert.equal(mistakes([reply(0, 'r', { text: undefined })], today(0)).length, 1);
  assert.deepEqual(mistakes([reply(0, 'r', { text: undefined, part: 'S1', question: 'sw-1-S1' })], today(0)), []);
});
test('a round has five questions of the chosen parts, the longest untouched first', () => {
  const log = Array.from({ length: 14 }, (_, i) => answer(14 - i, false, { question: `t-${i}`, part: i === 13 ? 7 : 5 })), round = nextRound(mistakes(log, today(20)), [5]);
  assert.deepEqual([round.length, round[0].question], [5, 't-12']);
});
test('settings: the newest wins, unknown or empty choices mean everything', () => {
  const save = (day: number, LR: PartId[]) => ({ ...base(day), type: 'settings', LR, SW: [] }) as LogEvent;
  assert.deepEqual(currentFocus([save(2, [5]), save(1, [7])]).LR, [5]);
  assert.equal(currentFocus([save(1, [])]).LR.length, 7);
  assert.equal(currentFocus([]).SW.length, 8);
});
test('solved parts include tests submitted in the old app', () => {
  const submit = (extra: object) => ({ ...base(1), type: 'submit', test: 't', correct: 1, total: 2, seconds: 1, ...extra }) as LogEvent;
  assert.deepEqual([...solvedParts([submit({ part: 5, style: 'steps' }), submit({ parts: [1, 2] })]).get('t')!.keys()], [5, 1, 2]);
  assert.deepEqual([...solvedParts([submit({ part: 'all' })]).get('t')!.keys()], [5, 6, 7]);
});
test('each section keeps its own paused test; old drafts, discarded and submitted ones are not offered', () => {
  const draft = (attempt: string, extra: object) => ({ ...base(1), attempt, type: 'draft', test: 't', answers: {}, times: {}, position: 0, ...extra }) as LogEvent;
  const log = [draft('old', { part: 5 }), draft('lr', { section: 'LR', parts: [5] }), draft('gone', { section: 'LR', parts: [5], discarded: true, t: at(5) }), draft('sent', { section: 'SW', parts: ['W1'] }), { ...base(2), attempt: 'sent', type: 'submit', test: 't', correct: 0, total: 0, seconds: 1 } as LogEvent];
  assert.deepEqual([openDraft(log, 'LR')?.attempt, openDraft(log, 'SW')], ['lr', undefined]);
});
test('the dashboard counts days, parts, mistakes and gives advice', () => {
  const log = [...Array.from({ length: 10 }, (_, i) => answer(0, i > 6, { question: `t-${i}` })), reply(1, 'r')], data = dashboard(log, at(1));
  assert.deepEqual([data.days.length, data.days.at(-1)!.count, data.days.at(-2)!.count, data.waiting], [14, 1, 10, 1]);
  assert.deepEqual(data.parts, [{ part: 5, right: 3, total: 10 }]);
  assert.deepEqual(data.mistakes, [{ part: 5, count: 7, kinds: [['Thì', 7]] }]);
  assert.match(data.advice.join('\n'), /5 câu đang chờ[^]*Part 5 đúng 30%[^]*1 câu Speaking, Writing/);
  assert.equal(dashboard([], at(1)).advice.length, 1);
});
test('a round says how many words and questions it has', () => {
  assert.deepEqual([roundText(5, 3), roundText(5, 0), roundText(0, 3), roundText(0, 0)], ['5 từ, 3 câu', '5 từ', '3 câu', '']);
  const log = Array.from({ length: 7 }, (_, i) => answer(0, false, { question: `t-${i}` }));
  assert.equal(dashboard(log, at(1), { words: 4, questions: 5 }).advice[0], 'Vào Luyện đề, bấm Luyện tập: 4 từ, 5 câu đang chờ.');
  assert.equal(dashboard([], at(1), { words: 4, questions: 0 }).advice[0], 'Vào Luyện đề, bấm Luyện tập: 4 từ đang chờ.');
});
test('trying a question again on the results page changes no score and no schedule', () => {
  const log = [answer(0, false), answer(1, true)], redo = { ...base(2), type: 'redo', question: 't-101', choice: 1, correct: true } as LogEvent;
  assert.deepEqual([mistakes([...log, redo], today(3)), dashboard([...log, redo], at(3))], [mistakes(log, today(3)), dashboard(log, at(3))]);
});
