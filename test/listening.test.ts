import assert from 'node:assert/strict';
import test from 'node:test';
import { firstAnswers, listenScore, listenTips, nextRound, roundFor } from '../lib/listening.ts';
import type { ListenEvent, ListenPart, ListenTest } from '../lib/types.ts';

const make = (id: string, one: number, two: number): ListenTest => ({ id, title: id, questions: Array.from({ length: one + two }, (_, i) => ({ n: i + 1, part: (i < one ? 1 : 2) as ListenPart, answer: 0, audio: `${i + 1}.mp3`, lines: ['a', 'b', 'c'] })) });
const tests = [make('x-test1', 6, 8), make('x-test2', 6, 13)];
let t = 0;
const heard = (id: string, n: number, correct = true, again?: boolean): ListenEvent => ({ id: String(++t), t, type: 'listen', device: 'd', attempt: 'a', question: `${id}-${n}`, part: n <= 6 ? 1 : 2, choice: correct ? 0 : 1, correct, seconds: 5, plays: 1, read: false, ...(again && { again }) });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const numbers = (events: ListenEvent[]) => { const r = nextRound(tests, events)!; return [r.test.id, ...r.questions.map((q) => q.n)]; };

test('rounds carry on where the last one stopped, without leaving one or two questions over', () => {
  assert.deepEqual(numbers([]), ['x-test1', ...range(1, 6)]);
  assert.deepEqual(numbers([heard('x-test1', 1), heard('x-test1', 2)]), ['x-test1', ...range(3, 6)]);
  assert.deepEqual(numbers(range(1, 6).map((n) => heard('x-test1', n))), ['x-test1', ...range(7, 14)]);
  assert.deepEqual(numbers(range(1, 6).map((n) => heard('x-test2', n))), ['x-test2', ...range(7, 12)]);
  assert.deepEqual(numbers(range(1, 19).map((n) => heard('x-test2', n))), ['x-test1', ...range(1, 6)]);
  assert.equal(nextRound(tests, [...range(1, 14).map((n) => heard('x-test1', n)), ...range(1, 19).map((n) => heard('x-test2', n))]), null);
});
test('only the first answer counts; a finished part offers its missed questions, then all of them', () => {
  const events = range(1, 6).map((n) => heard('x-test1', n, n !== 4)), answers = firstAnswers([...events, heard('x-test1', 4, true, true)]);
  assert.deepEqual(listenScore(tests[0], 1, answers), { total: 6, done: 6, correct: 5 });
  assert.deepEqual([roundFor(tests[0], 1, answers).again, roundFor(tests[0], 1, answers).questions.map((q) => q.n)], [true, [4]]);
  assert.equal(roundFor(tests[0], 1, firstAnswers(range(1, 6).map((n) => heard('x-test1', n)))).questions.length, 6);
});
test('tips fit the question', () => {
  const two = (question: string, lines: string[]) => listenTips({ n: 7, part: 2, answer: 0, audio: '', question, lines });
  assert.match(two('When does the shop open?', ['At nine.', 'Yes, it does.', 'On Main Street.'])[0], /When hỏi thời gian/);
  assert.match(two("Why don't we take a break?", ['Sure.', 'A coffee cup.', 'It broke.'])[0], /lời đề nghị/);
  assert.match(two('Would you like tea or coffee?', ['Tea, please.', 'Yes.', 'At noon.'])[0], /chọn một trong hai/);
  assert.match(two('The printer is broken again.', ["I'll call someone.", 'Yes, I printed it.', 'A new printer model.'])[0], /câu nói/);
  assert.match(two('The printer is broken again.', ["I'll call someone.", 'Yes.', 'A new printer model.'])[1], /“printer”/);
  const picture = (wrong: string) => listenTips({ n: 1, part: 1, answer: 0, audio: '', lines: ['A man is reading.', wrong] })[0];
  assert.match(picture('A wall is being painted.'), /being/);
  assert.match(picture('A wall has been painted.'), /không có trong tranh/);
});
