import assert from 'node:assert/strict';
import test from 'node:test';
import { dayOf, mistakes } from '../lib/progress.ts';
import { nextWords, unspoiled, vocabularyMisses, wordsToLearn, type Word } from '../lib/words.ts';
import type { Sources } from '../lib/screens.ts';
import type { LogEvent, Option, PartId, Question, ReadPart } from '../lib/types.ts';

const DAY = 864e5, START = new Date(2026, 0, 5, 10).getTime(), at = (day: number) => START + day * DAY, today = (day: number) => dayOf(at(day));
const question = (n: number, kind: string, text: string, words: string[], answer: number): Question =>
  ({ n, kind, text, answer, options: words.map((w): Option => [w, 'adj', `nghĩa ${w} ${n}`]), steps: [], explanation: '', marks: [] });
const QUESTIONS: [ReadPart, Question][] = [
  [5, question(101, 'Từ vựng (tính từ)', 'The _____ bag lasted for years.', ['durable', 'only', 'Quiet', 'late'], 0)],
  [5, question(102, 'Từ vựng (trạng từ)', 'Keep _____ in the hall.', ['only', 'quiet', 'soon', 'here'], 1)],
  [5, question(103, 'Từ loại', 'A _____ sign.', ['clear', 'clearly', 'clearing', 'cleared'], 0)],
  [6, question(131, 'Từ vựng (danh từ)', '', ['fee', 'gate', 'room', 'lamp'], 0)],
];
const sources = new Map<string, Sources>([['t', { reading: { id: 't', title: 'T', groups: QUESTIONS.map(([part, q]) => ({ part, passage: '', questions: [q] })) } }]]);
let n = 0;
const base = (day: number) => ({ id: `e${++n}`, t: at(day), device: 'd', attempt: 'a' });
const answer = (day: number, number: number, extra: object = {}) => {
  const [part, q] = QUESTIONS.find(([, x]) => x.n === number)!;
  return { ...base(day), type: 'answer', mode: 'exam', question: `t-${number}`, part, kind: q.kind, choice: 3, correct: false, seconds: 1, ...extra } as LogEvent;
};
const recall = (day: number, word: string, known: boolean) => ({ ...base(day), type: 'recall', word, known }) as LogEvent;
const list = (events: LogEvent[], parts: PartId[] = [5, 6]) => wordsToLearn(events, sources, parts);
const names = (words: Word[]) => words.map((w) => w.word).sort();
const find = (words: Word[], word: string) => words.find((w) => w.word === word);

test('a missed vocabulary question gives its four words; only the answer comes with the sentence', () => {
  const words = list([answer(0, 101)]), durable = find(words, 'durable')!;
  assert.deepEqual(names(words), ['durable', 'late', 'only', 'quiet']);
  assert.deepEqual([durable.answer, durable.partOfSpeech, durable.meaning, durable.sentence], [true, 'adj', 'nghĩa durable 101', 'The durable bag lasted for years.']);
  assert.ok(words.every((w) => w.word === 'durable' || (!w.answer && w.sentence === undefined)));
});
test('a blank counts as a miss; right answers and other kinds of questions give no words', () => {
  assert.equal(list([answer(0, 101, { choice: null })]).length, 4);
  assert.deepEqual(list([answer(0, 103), answer(0, 101, { correct: true })]), []);
});
test('a word of several questions is listed once, as the answer if it is one', () => {
  const words = list([answer(0, 101), answer(1, 102)]), quiet = find(words, 'quiet')!;
  assert.deepEqual(names(words), ['durable', 'here', 'late', 'only', 'quiet', 'soon']);
  assert.deepEqual([quiet.answer, quiet.meaning, quiet.sentence], [true, 'nghĩa quiet 102', 'Keep quiet in the hall.']);
  const reversed = find(list([answer(0, 102), answer(1, 101)]), 'quiet')!;
  assert.deepEqual([reversed.answer, reversed.meaning], [true, 'nghĩa quiet 102']);
});
test('only parts in focus give words, and Part 6 gives no sentence', () => {
  assert.deepEqual([list([answer(0, 131)], [5]), vocabularyMisses([answer(0, 131)], [5])], [[], []]);
  const fee = find(list([answer(0, 131)]), 'fee')!;
  assert.deepEqual([fee.answer, fee.sentence], [true, undefined]);
});
test('a question that left the question bank is skipped', () => assert.deepEqual(wordsToLearn([answer(0, 101)], new Map(), [5]), []));
test('a word known at first look is dropped, unless it was the answer', () => {
  const words = list([answer(0, 101), recall(1, 'only', true), recall(1, 'durable', true)]), durable = find(words, 'durable')!;
  assert.deepEqual([find(words, 'only'), durable.streak, durable.next], [undefined, 1, today(2)]);
});
test('a word forgotten at first look needs all five right answers', () => {
  const late = find(list([answer(0, 101), recall(1, 'late', false), recall(2, 'late', true)]), 'late')!;
  assert.deepEqual([late.streak, late.next], [1, today(3)]);
});
test('a word rests 1, 3, 7 and 14 days, then it is done', () => {
  const log = [answer(0, 101), ...[1, 2, 5, 12].map((d) => recall(d, 'durable', true))];
  assert.equal(find(list(log), 'durable')!.next, today(26));
  assert.equal(find(list([...log, recall(26, 'durable', true)]), 'durable'), undefined);
});
test('one day counts once, also when two devices ask the same word', () => {
  const durable = find(list([answer(0, 101), recall(1, 'durable', true), recall(1, 'durable', true)]), 'durable')!;
  assert.deepEqual([durable.streak, durable.next], [1, today(2)]);
});
test('a forgotten word starts again and returns the next day', () => {
  const durable = find(list([answer(0, 101), recall(1, 'durable', true), recall(2, 'durable', false)]), 'durable')!;
  assert.deepEqual([durable.streak, durable.next], [0, today(3)]);
});
test('a finished word returns when it is the answer of a later miss', () => {
  const log = [answer(0, 101), recall(1, 'quiet', true)];
  assert.equal(find(list(log), 'quiet'), undefined);
  const quiet = find(list([...log, answer(5, 102)]), 'quiet')!;
  assert.deepEqual([quiet.streak, quiet.next, quiet.answer], [0, '', true]);
  assert.equal(find(list([...log, answer(5, 101)]), 'quiet'), undefined);
});
test('a round has five due words: answers first, then the ones left alone longest', () => {
  const word = (name: string, answer: boolean, last: number, next = ''): Word => ({ word: name, partOfSpeech: 'n', meaning: '', answer, streak: 0, last, next });
  const words = [word('a', false, 9), word('b', false, 1), word('c', true, 5), word('d', true, 2), word('e', true, 0, today(3)), word('f', false, 3), word('g', false, 4)];
  assert.deepEqual(nextWords(words, today(2)).map((w) => w.word), ['d', 'c', 'b', 'f', 'g']);
  assert.equal(nextWords(words, today(3))[0].word, 'e');
});
test('a question waits for another day when its answer is a word of this round or of today', () => {
  const log = [answer(0, 101), answer(0, 102), answer(0, 103)], words = list(log), left = (events: LogEvent[], round: Word[], day: number) => unspoiled(mistakes(events, today(day)), round, events, sources, today(day)).map((m) => m.question);
  assert.deepEqual(left(log, [find(words, 'durable')!], 1), ['t-102', 't-103']);
  assert.deepEqual(left(log, [find(words, 'only')!], 1), ['t-101', 't-102', 't-103'], 'a wrong option gives nothing away');
  const looked = [...log, recall(1, 'quiet', false)];
  assert.deepEqual([left(looked, [], 1), left(looked, [], 2)], [['t-101', 't-103'], ['t-101', 't-102', 't-103']]);
});
