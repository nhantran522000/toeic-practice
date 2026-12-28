// node scripts/log.ts [days]   Summarise the event log: scores, weak kinds, and which step goes wrong. Read-only.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { causeOfMiss, kindOf } from '../lib/grading.ts';
import { computeProgress, dayOf, dueQuestions, splitId } from '../lib/rules.ts';
import { testsDir } from '../lib/test-bank.ts';
import type { LogEvent, Test } from '../lib/types.ts';

const MAX_MISSES = 60;
const tally = (list: (string | null)[]) => {
  const counts: Record<string, number> = {};
  for (const x of list) if (x) counts[x] = (counts[x] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} (${n})`).join('; ') || 'none';
};

export function summarise(events: LogEvent[], loadTest: (id: string) => Test, days = 7, now = Date.now()) {
  const progress = computeProgress(events), states = Object.values(progress.questions);
  const answers = events.filter((e) => e.type === 'answer').sort((a, b) => a.t - b.t), recent = answers.filter((e) => e.t > now - days * 864e5);
  const lines = [
    `${answers.length} answers, ${recent.length} in the last ${days} days. Due today: ${dueQuestions(progress, dayOf(now)).length}. Learning: ${states.filter((s) => !s.mastered).length}. Mastered after a miss: ${states.filter((s) => s.mastered).length}.`,
    '\n# Submitted',
    ...events.filter((e) => e.type === 'submit').sort((a, b) => a.t - b.t)
      .map((e) => `${dayOf(e.t)} ${e.test} ${e.part === 'all' ? 'full test' : `Part ${e.part}`}${e.style === 'steps' ? ', step by step' : ''}: ${e.correct}/${e.total}, ${Math.round(e.seconds / 60)} min (${e.device})`),
    '\n# By question kind (tests only)',
  ];

  const kinds: Record<string, { wrong: number; total: number; seconds: number }> = {};
  for (const e of answers.filter((a) => a.mode === 'exam' || a.mode === 'steps')) {
    const k = (kinds[`P${e.part} ${(e.kind || '?').replace(/\s*\(.*/, '')}`] ??= { wrong: 0, total: 0, seconds: 0 });
    k.total++;
    k.seconds += e.seconds;
    if (!e.correct) k.wrong++;
  }
  for (const [name, k] of Object.entries(kinds).sort((a, b) => b[1].wrong - a[1].wrong)) lines.push(`${name}: ${k.wrong}/${k.total} wrong, ${Math.round(k.seconds / k.total)}s average`);

  const stepped = recent.filter((e) => e.steps);
  const rate = (step: 'kind' | 'color' | 'clue') => {
    const list = stepped.flatMap((e) => e.steps![step] ?? []);
    return list.length ? `${list.filter((s) => s.correct).length}/${list.length} correct, ${Math.round(list.reduce((sum, s) => sum + s.seconds, 0) / list.length)}s average` : 'no data';
  };
  lines.push(
    `\n# Steps, last ${days} days: ${stepped.length} questions`,
    `Kind: ${rate('kind')}. Confused: ${tally(stepped.flatMap((e) => { const k = e.steps!.kind; return k && !k.correct ? `${k.expected} as ${k.chosen}` : []; }))}`,
    `Colours: ${rate('color')}. Confused: ${tally(stepped.flatMap((e) => (e.steps!.color?.wrong || []).map(([, used, right]) => `${right} as ${used}`)))}. Missed words: ${tally(stepped.flatMap((e) => (e.steps!.color?.missed || []).map(([word]) => word)))}`,
    `Clues: ${rate('clue')}. Missed in: ${tally(stepped.filter((e) => e.steps!.clue?.correct === false).map((e) => `P${e.part} ${kindOf(e.kind, e.part)}`))}`,
    `Eliminated the right answer: ${stepped.filter((e) => e.steps!.eliminate.wrong).length}. Looked up meanings: ${stepped.filter((e) => e.steps!.meaning).length}`,
    `Causes: ${tally(stepped.map(causeOfMiss))}`,
    `\n# Wrong answers, last ${days} days`,
  );

  for (const e of recent.filter((a) => !a.correct).slice(-MAX_MISSES)) {
    const [testId, number] = splitId(e.question), q = loadTest(testId).groups.flatMap((g) => g.questions).find((x) => x.n === number)!;
    lines.push([
      `${e.question} [${q.kind}] ${e.mode}, ${Math.round(e.seconds)}s, missed ${progress.questions[e.question].misses}x`, q.text || '(Part 6)',
      `chose ${e.choice == null ? 'nothing' : q.options[e.choice][0]}`, `answer ${q.options[q.answer][0]}`,
      e.steps && `${causeOfMiss(e)}; missed clues: ${e.steps.clue?.missed.join(', ') || '-'}`,
    ].filter(Boolean).join(' | '));
  }
  return lines.join('\n');
}

if (process.argv[1] === import.meta.filename) {
  const root = path.join(import.meta.dirname, '..'), dir = process.env.DATA_DIR || path.join(root, 'data');
  const db = new DatabaseSync(path.join(dir, 'log.sqlite'), { readOnly: true });
  const events = db.prepare('SELECT body FROM events').all().map((r) => JSON.parse(String(r.body)) as LogEvent);
  console.log(summarise(events, (id) => JSON.parse(fs.readFileSync(path.join(testsDir(root), `${id}.json`), 'utf8')), Number(process.argv[2]) || 7));
}
