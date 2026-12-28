// node log.js [days]   Summarise the event log: scores, weak kinds, and which step goes wrong. Read-only.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { findTestsDir } from './server.js';
import { causeOfMiss, kindOf } from './web/grading.mjs';
import { computeProgress, dayOf, dueQuestions, splitId } from './web/rules.mjs';

const MAX_MISSES = 60;
const tally = (list) => {
  const counts = {};
  for (const x of list) counts[x] = (counts[x] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} (${n})`).join('; ') || 'none';
};

export function summarise(events, loadTest, days = 7, now = Date.now()) {
  const progress = computeProgress(events), states = Object.values(progress.questions);
  const answers = events.filter((e) => e.type === 'answer').sort((a, b) => a.t - b.t), recent = answers.filter((e) => e.t > now - days * 864e5);
  const lines = [
    `${answers.length} answers, ${recent.length} in the last ${days} days. Due today: ${dueQuestions(progress, dayOf(now)).length}. Learning: ${states.filter((s) => !s.mastered).length}. Mastered after a miss: ${states.filter((s) => s.mastered).length}.`,
    '\n# Submitted',
    ...events.filter((e) => e.type === 'submit').sort((a, b) => a.t - b.t)
      .map((e) => `${dayOf(e.t)} ${e.test} ${e.part === 'all' ? 'full test' : `Part ${e.part}`}${e.style === 'steps' ? ', step by step' : ''}: ${e.correct}/${e.total}, ${Math.round(e.seconds / 60)} min (${e.device})`),
    '\n# By question kind (tests only)',
  ];

  const kinds = {};
  for (const e of answers.filter((a) => a.mode === 'exam' || a.mode === 'steps')) {
    const k = (kinds[`P${e.part} ${(e.kind || '?').replace(/\s*\(.*/, '')}`] ??= { wrong: 0, total: 0, seconds: 0 });
    k.total++;
    k.seconds += e.seconds;
    if (!e.correct) k.wrong++;
  }
  for (const [name, k] of Object.entries(kinds).sort((a, b) => b[1].wrong - a[1].wrong)) lines.push(`${name}: ${k.wrong}/${k.total} wrong, ${Math.round(k.seconds / k.total)}s average`);

  const stepped = recent.filter((e) => e.steps);
  const rate = (step) => {
    const list = stepped.filter((e) => e.steps[step]);
    return list.length ? `${list.filter((e) => e.steps[step].correct).length}/${list.length} correct, ${Math.round(list.reduce((s, e) => s + e.steps[step].seconds, 0) / list.length)}s average` : 'no data';
  };
  lines.push(
    `\n# Steps, last ${days} days: ${stepped.length} questions`,
    `Kind: ${rate('kind')}. Confused: ${tally(stepped.filter((e) => e.steps.kind && !e.steps.kind.correct).map((e) => `${e.steps.kind.expected} as ${e.steps.kind.chosen}`))}`,
    `Colours: ${rate('color')}. Confused: ${tally(stepped.flatMap((e) => (e.steps.color?.wrong || []).map(([, used, right]) => `${right} as ${used}`)))}. Missed words: ${tally(stepped.flatMap((e) => (e.steps.color?.missed || []).map(([word]) => word)))}`,
    `Clues: ${rate('clue')}. Missed in: ${tally(stepped.filter((e) => e.steps.clue && !e.steps.clue.correct).map((e) => `P${e.part} ${kindOf(e.kind, e.part)}`))}`,
    `Eliminated the right answer: ${stepped.filter((e) => e.steps.eliminate.wrong).length}. Looked up meanings: ${stepped.filter((e) => e.steps.meaning).length}`,
    `Causes: ${tally(stepped.map(causeOfMiss).filter(Boolean))}`,
    `\n# Wrong answers, last ${days} days`,
  );

  for (const e of recent.filter((a) => !a.correct).slice(-MAX_MISSES)) {
    const [testId, number] = splitId(e.question), q = loadTest(testId).groups.flatMap((g) => g.questions).find((x) => x.n === number);
    lines.push([
      `${e.question} [${q.kind}] ${e.mode}, ${Math.round(e.seconds)}s, missed ${progress.questions[e.question].misses}x`, q.text || '(Part 6)',
      `chose ${e.choice == null ? 'nothing' : q.options[e.choice][0]}`, `answer ${q.options[q.answer][0]}`,
      e.steps && `${causeOfMiss(e)}; missed clues: ${e.steps.clue?.missed.join(', ') || '-'}`,
    ].filter(Boolean).join(' | '));
  }
  return lines.join('\n');
}

if (process.argv[1] === import.meta.filename) {
  const root = import.meta.dirname, db = new DatabaseSync(path.join(process.env.DATA_DIR || path.join(root, 'data'), 'log.sqlite'), { readOnly: true });
  const events = db.prepare('SELECT body FROM events').all().map((r) => JSON.parse(r.body));
  console.log(summarise(events, (id) => JSON.parse(fs.readFileSync(path.join(findTestsDir(root), `${id}.json`))), Number(process.argv[2]) || 7));
}
