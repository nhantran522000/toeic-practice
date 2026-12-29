import assert from 'node:assert/strict';
import test from 'node:test';
import { extraTest } from '../lib/extra-questions.ts';
import { cluesFor } from '../lib/grading.ts';
import { excerpt, pickReading, pickSimilar, readingLength } from '../lib/practice.ts';
import type { AnswerEvent, Group, Mark, Question, Test } from '../lib/types.ts';

const mark = (text: string): Mark => ({ text, color: '', clue: true, strike: false, note: '' });
const question = (n: number, kind: string, clues: string[] = [], text = 'What is indicated?'): Question => ({ n, kind, text, answer: 0, explanation: '', steps: [], marks: clues.map(mark), options: [['a', 'ý', ''], ['b', 'ý', ''], ['c', 'ý', ''], ['d', 'ý', '']] });
const FILLER = Array.from({ length: 8 }, (_, i) => `Filler sentence number ${i} is here.`).join(' ');
const passage = `Garden News\n\nMr. Tan runs the shop. ${FILLER} The shop opens at nine. It sells seeds. It closes at five. ${FILLER}\n\n----------------------\n\nTo: Ann\n\n${FILLER} Bring two bags.\n\n| Item | Price |\n| --- | --- |\n| Seeds | $2 |\n| Pots | $5 |`;
const reading = (q: Question, text = passage): Group => ({ part: 7, passage: text, questions: [q] });
const cut = (q: Question) => excerpt(reading(q), q)?.passage;

test('an excerpt keeps the evidence with its neighbours and the opening line', () => {
  assert.equal(cut(question(147, 'Chi tiết', ['It sells seeds.'])), 'Garden News\n\n[…]\n\nThe shop opens at nine. It sells seeds. It closes at five.');
});
test('it adds the people a question names, whole tables, and every document used', () => {
  assert.match(cut(question(147, 'Chi tiết', ['It sells seeds.'], 'What is true about Mr. Tan?'))!, /Mr\. Tan runs the shop\./);
  const both = cut(question(147, 'Kết hợp 2 bài', ['It sells seeds.', 'Pots']))!;
  assert.ok(both.includes('\n----------------------\n') && both.includes('| Seeds | $2 |') && both.includes('To: Ann'));
  assert.equal(cut(question(147, 'Kết hợp 2 bài', ['It sells seeds.'])), undefined);
});
test('it needs evidence, all insertion points, and a word that occurs once', () => {
  assert.equal(cut(question(147, 'Chi tiết')), undefined);
  assert.equal(cut(question(147, 'Điền câu vào vị trí', ['It sells seeds.'])), undefined);
  assert.equal(cut(question(147, 'Từ đồng nghĩa', ['It sells seeds.'], 'The word "sentence" is closest in meaning to')), undefined);
  assert.match(cut(question(147, 'Từ đồng nghĩa', [], 'The word "closes" is closest in meaning to'))!, /It closes at five\./);
  assert.ok(cut(question(147, 'Chi tiết (NOT)', ['It sells seeds.']))!.includes(FILLER));
});
test('similar questions are unseen first, exact before wider, and come from the last tests', () => {
  const grammar = (id: string, kinds: string[]): Test => ({ id, title: id, groups: kinds.map((kind, i) => ({ part: 5, passage: '', questions: [question(101 + i, kind)] })) });
  const tests = [grammar('a', ['V (x)', 'V (y)']), grammar('b', ['V (x)', 'N']), grammar('c', ['V (x)', 'V (y)'])];
  const ids = (seen: string[], count: number) => pickSimilar('grammar|V (x)', tests, new Set(seen), count).map((p) => p.id);
  assert.deepEqual(ids([], 2), ['c-101', 'b-101']);
  assert.deepEqual(ids(['c-101'], 3), ['b-101', 'a-101', 'c-102']);
  assert.deepEqual(ids(['a-101', 'b-101', 'c-101', 'a-102', 'c-102'], 1), ['c-101']);
});
test('the daily passage is unseen, close to the wanted length, and grows after good days', () => {
  const q = [question(147, 'Chi tiết', ['It sells seeds.']), question(148, 'Suy luận', ['It closes at five.'])], group = (text: string): Group => ({ part: 7, passage: text, questions: q });
  const short = `The shop opens at nine. It sells seeds. It closes at five.`, bank: Test[] = [{ id: 'a', title: 'a', groups: [group(short), group(`${short} ${FILLER}`), group(passage)] }];
  assert.equal(pickReading(bank, new Set(), 10)!.group.passage, short);
  assert.equal(pickReading(bank, new Set(), 90)!.group.passage, `${short} ${FILLER}`);
  assert.equal(pickReading(bank, new Set(['a-147']), 10), null);
  const find = (day: number, correct: boolean): AnswerEvent => ({ id: `${day}${correct}${Math.random()}`, t: new Date(2027, 0, day, 9).getTime(), type: 'answer', mode: 'find', device: 'd', attempt: 'a', question: 'a-1', part: 7, kind: '', choice: null, correct, seconds: 1 });
  assert.deepEqual([readingLength([]), readingLength([find(1, true), find(1, true), find(2, true), find(2, false)])], [90, 100]);
});
test('every original question is well formed', () => {
  const questions = extraTest.groups.map((g) => g.questions[0]);
  assert.equal(new Set(questions.map((q) => q.n)).size, questions.length);
  for (const [i, q] of questions.entries()) {
    assert.equal(cluesFor(extraTest.groups[i], q).clues.length, q.marks.length, `clues of ${q.n}`);
    assert.equal(new Set(q.options.map((o) => o[0].toLowerCase())).size, 4, `options of ${q.n}`);
    assert.ok(q.explanation.toLowerCase().includes(q.options[q.answer][0].toLowerCase()) && /_{5}/.test(q.text), `answer of ${q.n}`);
  }
});
