import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { rateAll } from '../scripts/difficulty.ts';
import type { Test } from '../lib/types.ts';

const sample: Test = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../sample/sample-1.json'), 'utf8'));

test('word forms are easy, whole sentences and combined texts are hard', () => {
  const rate = rateAll([sample]), level = (kind: string) => sample.groups.flatMap((g) => g.questions.filter((q) => q.kind.startsWith(kind)).map((q) => rate(g, q)))[0];
  assert.deepEqual([level('Từ loại'), level('Điền câu'), level('Kết hợp')], [1, 3, 3]);
});
test('a NOT question is harder than the same question without it', () => {
  const group = sample.groups.find((g) => g.part === 7)!, question = { ...group.questions[0], kind: 'Suy luận', marks: [] }, rate = rateAll([sample]);
  assert.ok(rate(group, { ...question, text: 'What is NOT indicated about the path?' }) > rate(group, { ...question, text: 'Why will the path be closed?' }));
});
