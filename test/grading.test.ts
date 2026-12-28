import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { causeOfMiss, cluesFor, expectedColors, findPhrase, gradeClues, gradeColors, kindOf, kindsFor, splitUnits } from '../lib/grading.ts';
import { testsDir } from '../lib/test-bank.ts';
import type { Test, TestEntry } from '../lib/types.ts';

const root = path.join(import.meta.dirname, '..');
const readJson = (...file: string[]) => JSON.parse(fs.readFileSync(path.join(...file), 'utf8'));
const loadBank = (dir: string) => (readJson(dir, 'index.json') as TestEntry[]).map((t): [TestEntry, Test] => [t, readJson(dir, `${t.id}.json`)]);

for (const dir of new Set([path.join(root, 'sample'), testsDir(root)])) {
  test(`${path.basename(dir)}: every question is complete, and the model answer passes every step`, () => {
    const problems: string[] = [];
    let total = 0, withoutClues = 0;
    for (const [entry, { id, groups }] of loadBank(dir)) {
      const counts = { 5: 0, 6: 0, 7: 0 };
      assert.deepEqual(groups.map((g) => g.part), groups.map((g) => g.part).sort(), id);
      for (const group of groups) for (const q of group.questions) {
        total++;
        counts[group.part]++;
        const report = (what: string) => problems.push(`${id} ${q.n}: ${what}`);
        if (q.options.length !== 4 || !q.options.every((o) => o.length === 3 && o[0] && o[2]) || !q.options[q.answer] || !q.steps.length || !q.explanation) report('incomplete');
        if (group.part === 6 && !group.passage.includes(`[[${q.n}]]`)) report('no blank');
        if (!kindsFor(group.part).includes(kindOf(q.kind, group.part))) report(`kind ${q.kind}`);
        if (group.part === 5 && !gradeColors(q, expectedColors(q)).correct) report('colours');
        const search = cluesFor(group, q);
        if (!search.clues.length) { withoutClues++; continue; }
        if (!gradeClues(search, search.clues.map((c) => c.places[0][0]), group.part).correct || gradeClues(search, [], group.part).correct) report('clues');
      }
      assert.deepEqual(counts, entry.counts, id);
    }
    assert.deepEqual(problems, []);
    assert.ok(withoutClues <= total / 1000, `${withoutClues} questions without clues`);
  });
}

test('sentences are not cut at abbreviations, and table cells are separate', () => {
  const text = 'Dear Mr. Aldington,\nThanks for joining. Call at 5 p.m. on Friday!\n| Name | Fee |\n| A | $5 |';
  assert.deepEqual(splitUnits(text, 'sentence').map((r) => text.slice(...r)), ['Dear Mr. Aldington,', 'Thanks for joining.', 'Call at 5 p.m. on Friday!', 'Name', 'Fee', 'A', '$5']);
});
test('phrases match whole words first', () => assert.deepEqual(findPhrase('This is it', 'is'), [[5, 7]]));
test('missed and extra taps are reported, and the cause of a miss is inferred', () => {
  const [, { groups }] = loadBank(path.join(root, 'sample'))[0], [group] = groups, [q] = group.questions;
  const { missed, extra, correct } = gradeClues(cluesFor(group, q), [0, 1, 2], 5);
  assert.deepEqual([missed, extra.length, correct], [['postcards'], 3, false]);
  assert.equal(gradeColors(q, new Map()).correct, false);
  assert.equal(causeOfMiss({ correct: false, steps: { clue: { missed: [], extra: [], correct: false, seconds: 1 }, eliminate: { list: [], wrong: false }, meaning: false } }), 'chưa thấy dấu hiệu');
  assert.equal(causeOfMiss({ correct: true }), null);
});
