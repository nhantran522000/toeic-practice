import assert from 'node:assert/strict';
import test from 'node:test';
import { partsOf, passes, speakingTimes } from '../lib/parts.ts';
import { buildScreens, candidatesFor, pickTest, practiceScreens, timeLimit } from '../lib/screens.ts';
import { estimate, gradeRun } from '../lib/score.ts';
import type { ListenTest, PartId, SwTest, Test } from '../lib/types.ts';

const question = (n: number) => ({ n, text: `Q${n}`, options: ['a', 'b', 'c', 'd'].map((o): [string, string, string] => [o, 'n', 'nghĩa']), answer: 1, kind: 'Từ loại (danh từ)', steps: [], explanation: '', marks: [] });
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const reading: Test = { id: 't', title: 'T', groups: [...numbers(101, 130).map((n) => ({ part: 5 as const, passage: '', questions: [question(n)] })), { part: 6, passage: 'P6', questions: numbers(131, 146).map(question) }, { part: 7, passage: 'P7', questions: numbers(147, 200).map(question) }] };
const listening: ListenTest = {
  id: 't', title: 'T', questions: numbers(1, 31).map((n) => ({ n, part: n <= 6 ? 1 : 2, answer: 2, audio: `${n}.mp3`, seconds: 20, lines: n <= 6 ? ['w', 'x', 'y', 'z'] : ['x', 'y', 'z'] })),
  talks: [{ part: 3, audio: '32.mp3', seconds: 40, lines: [], questions: numbers(32, 70).map((n) => ({ n, text: 'Who?', options: ['a', 'b', 'c', 'd'], answer: 0 })) }, { part: 4, audio: '71.mp3', seconds: 40, lines: [], questions: numbers(71, 100).map((n) => ({ n, text: 'Who?', options: ['a', 'b', 'c', 'd'], answer: 0 })) }],
};
const sw: SwTest = { id: 'sw-1', title: 'S', items: [...([['S1', 1, 2], ['S3', 3, 4], ['S5', 5, 7], ['S8', 8, 10], ['S11', 11, 11], ['W1', 1, 5], ['W6', 6, 7], ['W8', 8, 8]] as const).flatMap(([part, a, b]) => numbers(a, b).map((n) => ({ part, n, text: 'Say it' })))] };
const all = { reading, listening, sw };

test('only the chosen parts, in the order of the test', () => {
  assert.deepEqual([...new Set(buildScreens(all, [7, 1, 5]).map((s) => s.part))], [1, 5, 7]);
  assert.deepEqual([...new Set(buildScreens(all, ['W1', 'S11', 'S1']).map((s) => s.part))], ['S1', 'S11', 'W1']);
});
test('spoken options stay hidden: Part 2 shows three letters without text', () => {
  const [screen] = buildScreens(all, [2]);
  assert.deepEqual([screen.questions[0].text, screen.questions[0].options, screen.audio], ['', ['', '', ''], '/media/t/7.mp3']);
});
test('practice keeps the passage and asks only the missed question', () => {
  const [screen, ...rest] = practiceScreens(buildScreens(all, [6, 7]), new Set(['t-150']));
  assert.deepEqual([screen.passage, screen.questions.map((q) => q.n), rest.length], ['P7', [150], 0]);
});
test('time limits: official for a whole section, a share for some parts', () => {
  assert.equal(timeLimit(buildScreens(all, [5]), 'LR'), 600);
  assert.equal(timeLimit(buildScreens(all, partsOf('LR')), 'LR'), 7200);
  assert.equal(timeLimit(buildScreens(all, [1]), 'LR'), 6 * 25);
  assert.equal(timeLimit(buildScreens(all, partsOf('SW')), 'SW'), (20 + 58) * 60); // 8 + 2 x 10 + 30 minutes of writing
  assert.deepEqual([speakingTimes(3), speakingTimes(7), speakingTimes(8)], [{ prepare: 45, speak: 30 }, { prepare: 3, speak: 30 }, { prepare: 3, speak: 15, read: 45 }]);
});
test('a new test has every chosen part, unsolved ones first, then the one solved longest ago', () => {
  const candidates = candidatesFor('LR', [{ id: 'b', title: 'B', counts: { 5: 30, 6: 16, 7: 54 } }, { id: 't', title: 'T', counts: { 5: 30, 6: 16, 7: 54 } }], [listening, { ...listening, id: 'c' }], []);
  assert.equal(pickTest(candidates, new Map(), [1, 5], () => 0.99), 't');
  assert.equal(pickTest(candidates, new Map([['b', new Map<PartId, number>([[5, 1]])]]), [5], () => 0), 't');
  assert.equal(pickTest(candidates, new Map([['b', new Map<PartId, number>([[5, 9], [6, 1]])], ['t', new Map<PartId, number>([[5, 4]])]]), [5]), 't');
  assert.equal(pickTest(candidates, new Map(), ['W1']), null);
});
test('grading: a blank is wrong, replies wait, and practice is not a submitted test', () => {
  const screens = buildScreens(all, [5]).slice(0, 3), run = { attempt: 'a', test: 't', section: 'LR' as const, parts: [5 as const], mode: 'exam' as const, device: 'd', t: 1, seconds: 9.6 };
  const events = gradeRun(screens, { 't-101': { choice: 1 }, 't-102': { choice: 0 } }, { 't-101': 4 }, run);
  assert.deepEqual(events.map((e) => (e.type === 'answer' ? [e.choice, e.correct, e.seconds, e.kind] : e.type === 'submit' && [e.correct, e.total, e.seconds])), [[1, true, 4, 'Từ loại'], [0, false, 0, 'Từ loại'], [null, false, 0, 'Từ loại'], [1, 3, 10]]);
  assert.equal(gradeRun(screens, {}, {}, { ...run, mode: 'practice' }).length, 3);
  const [spoken, written] = gradeRun(buildScreens(all, ['S11', 'W8']), { 'sw-1-S11': { recording: 'r1' }, 'sw-1-W8': { text: '  ' } }, {}, { ...run, section: 'SW' });
  assert.ok(spoken.type === 'response' && spoken.recording === 'r1' && written.type === 'response' && !('text' in written));
});
test('estimated scores and pass marks', () => {
  assert.deepEqual([estimate(0, 0), estimate(100, 100)], [10, 990]);
  assert.deepEqual([passes(2, 3), passes(1, 3), passes(3, 4), passes(2, 4), passes(4, 5), passes(3, 5)], [true, false, true, false, true, false]);
});
