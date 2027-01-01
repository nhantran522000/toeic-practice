import assert from 'node:assert/strict';
import test from 'node:test';
import { summarise } from '../scripts/log.ts';
import type { LogEvent, Step } from '../lib/types.ts';

test('the summary tells what happened at each question', () => {
  const t = Date.now(), base = { t, device: 'd', attempt: 'a' };
  const answer = (n: number, choice: number | null, correct: boolean) => ({ ...base, id: `a-${n}`, type: 'answer', mode: 'exam', question: `t-${n}`, part: 5, kind: 'Từ vựng', choice, correct, seconds: 9 }) as LogEvent;
  const trace: Step[] = [[t, 'start', 's1'], [t + 4000, 'choose', 't-1', 0], [t + 6000, 'choose', 't-1', 2], [t + 7000, 'open', 's2'], [t + 8000, 'select', 's2', 'consent'], [t + 9000, 'away', 's2'], [t + 9500, 'back', 's2'], [t + 9900, 'submit', 's2']];
  const draft = { ...base, id: 'draft-a', type: 'draft', test: 't', answers: {}, times: {}, position: 1, notes: { s2: 'không hiểu\nconsent' }, trace } as LogEvent;
  const find = (id: string) => ({ question: { id, n: 1, part: 5 as const, text: '', options: [], kind: '' }, screen: { key: id === 't-1' ? 's1' : 's2', test: 't', part: 5 as const, questions: [] } });
  const lines = summarise([draft, answer(1, 2, true), answer(2, null, false)], find).split('\n');
  assert.deepEqual(lines.slice(-2), ['t-1 right 9s | chose A > C, first after 4s', 't-2 BLANK 9s | left the page 1 times | selected: consent | note: không hiểu consent']);
});

test('the summary lists forgotten words and second tries, and leaves out answers that were only looked up', () => {
  const t = Date.now(), base = { t, device: 'd', attempt: 'a' };
  const recall = (id: string, word: string, known: boolean, extra = {}) => ({ ...base, id, type: 'recall', word, known, ...extra }) as LogEvent;
  const redo = (n: number, choice: number | null, correct: boolean) => ({ ...base, id: `redo-${n}`, type: 'redo', question: `t-${n}`, choice, correct }) as LogEvent;
  const none = summarise([], () => undefined), log = [recall('1', 'glance', false), recall('2', 'glance', false), recall('3', 'pinch', true), recall('4', 'speech', false, { t: t - 30 * 864e5 }), redo(2, 2, true), redo(3, null, false), redo(4, 0, false)];
  assert.ok(!/not remembered|Tried again/.test(none));
  const text = summarise(log, () => undefined);
  assert.ok(text.includes('\n# Words not remembered, last 7 days\nglance x2\n\n# Tried again on the results page, last 7 days: right 1/2\nt-2 right, chose C\nt-4 WRONG, chose A'), text);
});
