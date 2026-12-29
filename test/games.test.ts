import assert from 'node:assert/strict';
import test from 'node:test';
import { choiceCount, pickDuels, pickPairs, pictureOf, shortMeaning, shuffled } from '../lib/games.ts';
import { computeProgress } from '../lib/rules.ts';
import type { AnswerEvent, LogEvent, Option, PlayEvent, Question, Test } from '../lib/types.ts';

let next = 0;
const play = (item: string, firstTry = true, extra: Partial<PlayEvent> = {}): PlayEvent => ({ id: `p${++next}`, t: next, type: 'play', device: 'd', attempt: 'a', game: 'match', item, firstTry, seconds: 3, ...extra });
const question = (n: number, kind: string, options: Option[], text = 'The _____ is new.'): Question => ({ n, kind, text, options, answer: 1, steps: ['', ''], explanation: '', marks: [{ text: 'is new', color: '', clue: true, strike: false, note: '' }] });
const four: Option[] = [['newly', 'adv', 'mới đây'], ['news', 'n', 'tin tức'], ['renew', 'v', 'gia hạn'], ['novelty', 'n', 'sự mới lạ']];
const miss: AnswerEvent = { id: 'm', t: 1, type: 'answer', mode: 'steps', device: 'd', attempt: 'a', question: 'x-101', part: 5, kind: 'N (a)', choice: 0, correct: false, seconds: 9 };

test('meanings are cut down to one short phrase', () => {
  assert.deepEqual(['n · ngân sách, ngân quỹ; túi', 'restore: v · Phục chế (tranh)', 'thu hút', 'n · (thơ ca)', `n · ${'dài '.repeat(12)}`].map(shortMeaning), ['ngân sách', 'phục chế', 'thu hút', '', '']);
});
test('pairs are distinct, looked-up words come first and played words last', () => {
  const lookup: LogEvent = { id: 'l', t: 1, type: 'lookup', device: 'd', attempt: '', word: 'budget', sentence: 'A budget.', found: true };
  const questions = [question(1, 'k', four), question(2, 'k', [['alpha', 'n', 'tin tức'], ['bravo', 'n', 'dũng cảm'], ['since', 'prep', 'kể từ'], ['two words', 'n', 'hai từ']])];
  const words = (events: LogEvent[]) => pickPairs(events, questions, { budget: ['n · ngân sách'] }).map((p) => p.word);
  assert.deepEqual(words([lookup]), ['budget', 'news', 'bravo', 'newly', 'renew']);
  assert.deepEqual(words([lookup, play('budget')]), ['news', 'bravo', 'newly', 'renew', 'novelty']);
  assert.deepEqual(pickPairs([], [], {}), []);
});
test('duels use unseen questions of missed kinds and keep rare kinds for real practice', () => {
  const list = (kind: string, from: number, count: number) => Array.from({ length: count }, (_, i) => question(from + i, kind, four));
  const bank: Test[] = [{ id: 't', title: 't', groups: [...list('N (a)', 1, 3), ...list('N (b)', 100, 25), ...list('V', 200, 5)].map((q) => ({ part: 5, passage: '', questions: [q] })) }];
  const duels = pickDuels([miss], bank);
  assert.deepEqual(duels.map((d) => d.id), ['t-100', 't-101', 't-102', 't-103', 't-104']);
  assert.deepEqual(duels[0].options, [0, 1]); // the answer and the option with another part of speech
  assert.equal(pickDuels([miss, play('t-100', true, { game: 'duel', choices: 2 })], bank)[0].id, 't-101');
  assert.deepEqual(pickDuels([], []), []);
});
test('choices grow from two to four after good runs only', () => {
  const run = (choices: number, right: number) => Array.from({ length: 20 }, (_, i) => play(`q${i}`, i < right, { game: 'duel', choices }));
  assert.deepEqual([choiceCount([]), choiceCount(run(2, 16)), choiceCount(run(2, 17)), choiceCount([...run(2, 20), ...run(3, 20)]), choiceCount([...run(2, 20), ...run(3, 20), ...run(4, 20)])], [2, 2, 3, 4, 4]);
});
test('games mark questions as seen but never change skills or drafts', () => {
  const progress = computeProgress([miss, play('t-100', true, { game: 'duel' })]);
  assert.ok(progress.seen.has('t-100'));
  assert.deepEqual(progress.skills, computeProgress([miss]).skills);
});
test('nine rounds complete a picture, and it stays visible until the next round', () => {
  assert.deepEqual([0, 1, 9, 10].map(pictureOf), [{ picture: 0, pieces: 0 }, { picture: 0, pieces: 1 }, { picture: 0, pieces: 9 }, { picture: 1, pieces: 1 }]);
  assert.deepEqual(shuffled([3, 1, 2]).sort(), [1, 2, 3]);
});
