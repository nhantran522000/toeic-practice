import assert from 'node:assert/strict';
import test from 'node:test';
import { guideFor } from '../lib/easy.ts';
import { tipFor } from '../lib/tips.ts';
import { computeProgress } from '../lib/rules.ts';
import type { AnswerEvent, Question } from '../lib/types.ts';

const question = (extra: Partial<Question> = {}): Question => ({
  n: 1, text: 'We comply _____ the law.', kind: 'Giới từ (comply with)', answer: 1, explanation: 'B. with',
  options: [['however', 'adv', 'tuy nhiên'], ['with', 'prep', 'với'], ['because', 'conj', 'bởi vì'], ['from', 'prep', 'từ']],
  steps: ['Nhìn đáp án: with, from, because', 'Sau chỗ trống là N => loại A', 'comply => with'],
  marks: [{ text: 'comply', color: 'b', clue: true, strike: false, note: 'comply With sth: tuân thủ | withdraw' }], ...extra,
});

test('the guide gives the formula, then the reason to cross out every wrong option', () => {
  assert.deepEqual(guideFor(question(), 5), { clue: 'comply', steps: [
{ title: 'Giới từ (comply with)', formula: 'comply With sth: tuân thủ', lines: ['comply: withdraw', 'Sau chỗ trống là N => loại A'], tip: 'Sau chỗ trống có S + V: although, because, while. Chỉ có cụm danh từ: despite, because of, during.' },
    { title: 'Loại A, C, D', lines: ['comply => with', 'Không phải giới từ: A, C', 'Không hợp nghĩa hoặc cách dùng: D'] },
  ] });
});
test('the clue with a formula comes first, otherwise the evidence', () => {
  const mark = (text: string, note: string) => ({ text, color: '' as const, clue: true, strike: false, note });
  assert.equal(guideFor(question({ marks: [mark('a', 'nghĩa'), mark('b', '___ + V => ADV')] }), 5).clue, 'b');
  assert.equal(guideFor(question({ kind: 'Chi tiết', marks: [mark('a', 'nghĩa'), mark('b', 'bằng chứng')] }), 7).clue, 'b');
  assert.equal(guideFor(question({ marks: [] }), 5).clue, undefined);
});
test('easy answers never change scores, mastery or the practice plan', () => {
  const answer: AnswerEvent = { id: 'a', t: 1, type: 'answer', mode: 'easy', device: 'd', attempt: 'x', question: 't-101', part: 5, kind: 'N', choice: 0, correct: false, seconds: 3 };
  const progress = computeProgress([answer, { id: 's', t: 2, type: 'submit', style: 'easy', device: 'd', attempt: 'x', test: 't', part: 5, correct: 0, total: 1, seconds: 3 }]);
  assert.deepEqual([progress.skills, progress.openMisses, progress.tests, [...progress.seen], progress.drafts], [{}, {}, {}, ['t-101'], []]);
});
test('tips follow the detailed kind, the options and the answer', () => {
  const tip = (kind: string, part: 5 | 7 = 5, options = question().options.map(([w, , m]): [string, string, string] => [w, 'n', m])) => tipFor(question({ kind, options }), part);
  assert.match(tip('Từ loại (ADJ + N)'), /-tion/);
  assert.match(tip('Từ loại (so sánh nhất)'), /most/);
  assert.match(tip('Dạng động từ (tương lai hoàn thành)'), /will have/);
  assert.match(tip('Giới từ (thời gian)', 5, [['by', 'prep', ''], ['until', 'prep', ''], ['at', 'prep', ''], ['on', 'prep', '']]), /kéo dài/);
  assert.match(tip('Đại từ (sở hữu)', 5, [['they', 'pron', ''], ['their', 'det', ''], ['them', 'pron', ''], ['theirs', 'pron', '']]), /their/);
  assert.match(tip('Đại từ (sở hữu)', 5, [['they', 'pron', ''], ['theirs', 'pron', ''], ['them', 'pron', ''], ['their', 'det', '']]), /mine/);
  assert.match(tip('Chi tiết (NOT)', 7), /3 đáp án/);
});
