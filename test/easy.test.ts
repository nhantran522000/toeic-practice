import assert from 'node:assert/strict';
import test from 'node:test';
import { easyHints, guidedSteps } from '../lib/easy.ts';
import { kindsFor } from '../lib/grading.ts';
import { computeProgress } from '../lib/rules.ts';
import type { AnswerEvent, Question } from '../lib/types.ts';

const question = (extra: Partial<Question> = {}): Question => ({
  n: 1, text: 'We comply _____ the law.', kind: 'Giới từ (comply with)', answer: 1, explanation: 'B. with',
  options: [['however', 'adv', 'tuy nhiên'], ['with', 'prep', 'với'], ['because', 'conj', 'bởi vì'], ['from', 'prep', 'từ']],
  steps: ['Nhìn đáp án: with, from, because', 'Sau chỗ trống là N => loại A', 'comply => with'],
  marks: [{ text: 'comply', color: 'b', clue: true, strike: false, note: 'comply With sth: tuân thủ | withdraw' }], ...extra,
});

test('hints keep everything but the answer', () => {
  assert.deepEqual(easyHints(question()), {
    kind: 'Giới từ (comply ___)', dropped: [0, 2],
    notes: [{ text: 'comply', note: 'comply ___ sth: tuân thủ | withdraw' }],
    steps: ['Nhìn đáp án: with, from, because', 'Sau chỗ trống là N => loại A', 'comply => ___'],
  });
});
test('hints that decide between the last two options are removed', () => {
  const hints = easyHints(question({ steps: ['Nhìn đáp án: chỉ có B hợp', 'D sai: 9 A.M.', 'Loại A, D => còn B', 'Không dùng because', 'Mở lúc 9 A.M.'] }));
  assert.deepEqual(hints.dropped, [0, 3]); // the options rejected by letter come first
  assert.deepEqual(hints.steps, ['', 'D sai: 9 A.M.', '', '', 'Mở lúc 9 A.M.']);
});
test('easy answers never change scores, mastery or the practice plan', () => {
  const answer: AnswerEvent = { id: 'a', t: 1, type: 'answer', mode: 'easy', device: 'd', attempt: 'x', question: 't-101', part: 5, kind: 'N', choice: 0, correct: false, seconds: 3 };
  const progress = computeProgress([answer, { id: 's', t: 2, type: 'submit', style: 'easy', device: 'd', attempt: 'x', test: 't', part: 5, correct: 0, total: 1, seconds: 3 }]);
  assert.deepEqual([progress.skills, progress.openMisses, progress.tests, [...progress.seen], progress.drafts], [{}, {}, {}, ['t-101'], []]);
});
test('every kind of question has its own way of thinking', () => {
  for (const part of [5, 6, 7] as const) for (const kind of kindsFor(part)) {
    const steps = guidedSteps(kind, part);
    assert.equal(steps.length, 4);
    assert.ok(steps.every((s) => s.think.length === 2), `${part} ${kind}`);
  }
});
