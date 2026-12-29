import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { summarise } from '../scripts/log.ts';
import { upgradeEvent } from '../lib/legacy.ts';
import type { AnswerEvent, StepLog } from '../lib/types.ts';

const load = (id: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../sample', `${id}.json`), 'utf8'));
const t = Date.now();

test('the summary shows scores, weak kinds, chosen answers and causes', () => {
  const steps: StepLog = { kind: { chosen: 'Từ vựng', expected: 'Từ loại', correct: false, seconds: 4 }, clue: { missed: ['postcards'], extra: [], correct: false, seconds: 6 }, eliminate: { list: [], wrong: false }, meaning: true };
  const answer = (n: number, choice: number, correct: boolean, extra: Partial<AnswerEvent> = {}): AnswerEvent => ({ id: `a${n}`, t, type: 'answer', attempt: 'a', device: 'd', question: `sample-1-${n}`, part: 5, kind: 'Từ loại (ADJ + N)', choice, correct, seconds: 20, mode: 'steps', ...extra });
  const text = summarise([answer(101, 0, false, { steps }), answer(102, 2, true), answer(103, 1, true, { mode: 'similar', skill: 'grammar|Từ loại (ADJ + N)' }), { id: 's', t, type: 'submit', attempt: 'a', device: 'd', test: 'sample-1', part: 5, correct: 1, total: 2, seconds: 60 }], load);
  for (const expected of [/Part 5: 1\/2, 1 min/, /P5 Từ loại: 1\/2 wrong, 20s average/, /chose color \| answer colorful/, /Từ loại as Từ vựng \(1\)/, /missed clues: postcards/, /Từ loại \(ADJ \+ N\): 0\/3, due .*, missed 1x, fresh 1\/1/]) assert.match(text, expected);
  assert.match(summarise([], load), /^0 answers/);
});
test('events from the first version are translated; current events pass through', () => {
  assert.deepEqual(upgradeEvent({ id: 'dang-a', t: 1, loai: 'dang', may: 'd', luot: 'a', de: 't', phan: 5, tra_loi: { 101: 1 }, giay: { 0: 2 }, vi_tri: 0 }),
    { id: 'draft-a', t: 1, type: 'draft', device: 'd', attempt: 'a', part: 5, test: 't', answers: { 101: 1 }, position: 0, times: { 0: 2 } });
  const old = { id: 'a-1', t: 1, loai: 'tl', may: 'd', luot: 'a', cau: 't-101', phan: 5, k: 'x', chon: 1, dung: false, giay: 3, che_do: 'buoc', buoc: { dang: { chon: 'A', mau: 'B', dung: false, giay: 1 }, dh: { sot: ['w'], thua: [], dung: false, giay: 1 }, loai: { ds: [2], nham: false }, nghia: true, chon: { giay: 1 } } };
  const now = upgradeEvent(old) as AnswerEvent, steps = now.steps!;
  assert.deepEqual([now.mode, now.correct, steps.kind!.expected, steps.clue!.missed, steps.eliminate, steps.choose], ['steps', false, 'B', ['w'], { list: [2], wrong: false }, { seconds: 1 }]);
  assert.equal(upgradeEvent(now), now);
});
