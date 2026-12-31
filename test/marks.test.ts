import assert from 'node:assert/strict';
import test from 'node:test';
import { pieces, placeMarks } from '../lib/marks.ts';
import type { Mark } from '../lib/types.ts';

const mark = (text: string, more: Partial<Mark> = {}): Mark => ({ text, color: '', clue: true, strike: false, note: '', ...more });
const found = (text: string, { range: [a, b] }: { range: [number, number] }) => `${a}:${text.slice(a, b)}`;
const place = (question: string, passage: string, marks: Mark[], n = 131) => {
  const placed = placeMarks({ n, text: question, marks }, passage);
  return { question: placed.question.map((m) => found(question, m)), passage: placed.passage.map((m) => found(passage, m)) };
};

test('a mark goes to the question when its words are there, otherwise to the passage', () => {
  assert.deepEqual(place('Why is it closed?', 'It is closed for tree trimming.', [mark('closed'), mark('tree trimming')]), { question: ['10:closed'], passage: ['17:tree trimming'] });
  assert.deepEqual(place('Why is it closed?', 'It is closed.', [mark('closed'), mark('closed')]), { question: ['10:closed'], passage: ['6:closed'] });
  assert.deepEqual(place('Why?', 'Because.', [mark('missing')]), { question: [], passage: [] });
});
test('of several places, whole words nearest to the blank win', () => {
  assert.deepEqual(place('The other staff met _____ the manager.', '', [mark('the')]).question, ['26:the']);
  assert.deepEqual(place('', 'We are open. They are [[131]] today. You are here.', [mark('are')]).passage, ['18:are']);
});
test('overlapping marks share their words, and a mark across table cells skips the lines between them', () => {
  const text = 'new hires learn', marks = placeMarks({ n: 101, text, marks: [mark('new hires', { color: 'y', clue: false }), mark('hires')] }, '').question;
  assert.deepEqual(pieces(text, [0, text.length], marks).map((p) => [p.text, p.marks.length]), [['new ', 1], ['hires', 2], [' learn', 0]]);
  const row = '| Paper | $8 |', [placed] = placeMarks({ n: 180, text: '', marks: [mark('Paper | $8')] }, row).passage;
  assert.deepEqual(pieces(row, [2, 7], [placed]).map((p) => [p.text, p.marks.length]), [['Paper', 1]]);
  assert.deepEqual(pieces(row, [10, 12], [placed]).map((p) => [p.text, p.marks.length]), [['$8', 1]]);
});
