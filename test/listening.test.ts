import assert from 'node:assert/strict';
import test from 'node:test';
import { firstAnswers, listenScore, listenTips, nextRound, roundFor, talkTip } from '../lib/listening.ts';
import type { ListenEvent, ListenTest } from '../lib/types.ts';

const make = (id: string, one: number, two: number): ListenTest => ({ id, title: id, questions: Array.from({ length: one + two }, (_, i) => ({ n: i + 1, part: (i < one ? 1 : 2) as 1 | 2, answer: 0, audio: `${i + 1}.mp3`, lines: ['a', 'b', 'c'] })), talks: [] });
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
test('talks come one at a time after the short parts, and missed ones take turns afterwards', () => {
  const talk = (part: 3 | 4, n: number) => ({ part, audio: `${n}.mp3`, lines: [], questions: [n, n + 1, n + 2].map((k) => ({ n: k, text: '', options: ['a', 'b', 'c', 'd'], answer: 0 })) });
  const one = { ...make('y-test1', 3, 0), talks: [talk(3, 32), talk(3, 35), talk(4, 71)] }, first = range(1, 3).map((n) => heard('y-test1', n));
  const next = (events: ListenEvent[]) => { const r = nextRound([one], events); return r && [r.part, r.questions[0].n, r.again]; };
  const answer = (n: number, missed: boolean, again?: boolean) => [n, n + 1, n + 2].map((k) => heard('y-test1', k, !(missed && k === n), again));
  const three = [...first, ...answer(32, true), ...answer(35, true)];
  assert.deepEqual([next(first), next([...first, ...answer(32, true)]), next(three), next([...three, ...answer(71, false)])], [[3, 32, false], [3, 35, false], [4, 71, false], null]);
  const again = (events: ListenEvent[]) => { const r = roundFor(one, 3, firstAnswers(events)); return [r.questions[0].n, r.again]; };
  assert.deepEqual([again(three), again([...three, ...answer(32, false, true)])], [[32, true], [35, true]]);
  assert.deepEqual(listenScore(one, 3, firstAnswers(three)), { total: 6, done: 6, correct: 4 });
});
test('talk tips say where to listen', () => {
  for (const [text, tip] of [['Look at the graphic. Which room is free?', /bảng/], ['What does the man mean when he says, "It is late"?', /trước và ngay sau/], ['What will the woman do next?', /mấy câu cuối/], ['What problem does the man mention?', /vấn đề/], ['What does the man ask the woman to do?', /yêu cầu/], ['Where do the speakers work?', /câu đầu/], ['What does the woman like?', /từ khóa/]] as const) assert.match(talkTip(text), tip, text);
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
