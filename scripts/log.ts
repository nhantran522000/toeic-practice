// node scripts/log.ts [days]   Summarise the event log: scores, weak kinds, and which step goes wrong. Read-only.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { extraTest } from '../lib/extra-questions.ts';
import { choiceCount } from '../lib/games.ts';
import { causeOfMiss, kindOf } from '../lib/grading.ts';
import { computeProgress, dailyPlan, dayOf, skillName, skillOf, splitId } from '../lib/rules.ts';
import { testsDir } from '../lib/test-bank.ts';
import { wordStates } from '../lib/words.ts';
import type { LogEvent, Test } from '../lib/types.ts';

const MAX_MISSES = 60;
const tally = (list: (string | null)[]) => {
  const counts: Record<string, number> = {};
  for (const x of list) if (x) counts[x] = (counts[x] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} (${n})`).join('; ') || 'none';
};

export function summarise(events: LogEvent[], loadTest: (id: string) => Test, days = 7, now = Date.now()) {
  const progress = computeProgress(events), states = Object.values(progress.skills), plan = dailyPlan(progress, events, dayOf(now));
  const answers = events.filter((e) => e.type === 'answer').sort((a, b) => a.t - b.t), recent = answers.filter((e) => e.t > now - days * 864e5);
  const lines = [
    `${answers.length} answers, ${recent.length} in the last ${days} days. To practise today: ${plan.total} questions. Kinds being learned: ${states.filter((s) => !s.mastered).length}. Mastered after a miss: ${states.filter((s) => s.mastered).length}.`,
    '\n# Submitted',
    ...events.filter((e) => e.type === 'submit').sort((a, b) => a.t - b.t)
      .map((e) => `${dayOf(e.t)} ${e.test} ${e.part === 'all' ? 'full test' : `Part ${e.part}`}${e.style ? { steps: ', step by step', easy: ', easy mode with hints' }[e.style] : ''}: ${e.correct}/${e.total}, ${Math.round(e.seconds / 60)} min (${e.device})`),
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

  lines.push('\n# Missed kinds: rounds passed out of 3, next due, misses, fresh questions right');
  const fresh = answers.filter((e) => e.mode === 'similar');
  for (const [skill, s] of Object.entries(progress.skills).sort((a, b) => b[1].misses - a[1].misses)) {
    const tried = fresh.filter((e) => e.skill === skill);
    lines.push(`${skillName(skill)}: ${s.mastered ? 'mastered' : `${s.level}/3, due ${s.due}`}, missed ${s.misses}x, fresh ${tried.filter((e) => e.correct).length}/${tried.length}`);
  }
  const reading = recent.filter((e) => e.mode === 'find'), excerpts = recent.filter((e) => e.mode === 'similar' && e.part === 7);
  lines.push(`\n# Part 7 practice, last ${days} days`, `Evidence found: ${reading.filter((e) => e.correct).length}/${reading.length}. Excerpts: ${excerpts.filter((e) => e.correct).length}/${excerpts.length} right, whole passage opened ${excerpts.filter((e) => e.fullPassage).length}x`);

  const since = events.filter((e) => e.t > now - days * 864e5), cards = since.filter((e) => e.type === 'word'), words = [...wordStates(events).values()];
  lines.push(
    `\n# Vocabulary, last ${days} days`,
    `Looked up: ${tally(since.flatMap((e) => (e.type === 'lookup' ? e.word : [])))}. Not in the dictionary: ${tally(since.flatMap((e) => (e.type === 'lookup' && !e.found ? e.word : [])))}`,
    `Cards remembered: ${cards.filter((e) => e.known).length}/${cards.length}. Forgotten: ${tally(cards.flatMap((e) => (e.known ? [] : e.word)))}. Words learned: ${words.filter((s) => s.mastered).length}/${words.length}`,
  );

  const played = since.filter((e) => e.type === 'play');
  lines.push(`\n# Games, last ${days} days: ${since.filter((e) => e.type === 'round').length} rounds, ${choiceCount(events)} choices per question`);
  for (const game of ['match', 'duel'] as const) {
    const list = played.filter((e) => e.game === game);
    if (list.length) lines.push(`${game}: ${list.filter((e) => e.firstTry).length}/${list.length} at the first try, ${Math.round(list.reduce((sum, e) => sum + e.seconds, 0) / list.length)}s average. Missed: ${tally(list.flatMap((e) => (e.firstTry ? [] : e.item)))}`);
  }

  const heard = since.filter((e) => e.type === 'listen'), rightOf = (list: typeof heard) => `${list.filter((e) => e.correct).length}/${list.length}`;
  if (heard.length) {
    lines.push(`\n# Listening, last ${days} days: right/answered`);
    for (const part of [1, 2, 3, 4] as const) {
      const all = heard.filter((e) => e.part === part), first = all.filter((e) => !e.again);
      if (all.length) lines.push(`Part ${part}: by ear ${rightOf(first.filter((e) => !e.read))}, with the text shown ${rightOf(first.filter((e) => e.read))}, heard again ${rightOf(all.filter((e) => e.again))}. Played ${(all.reduce((sum, e) => sum + e.plays, 0) / all.length).toFixed(1)}x per question. Missed: ${tally(first.flatMap((e) => (e.correct ? [] : e.question)))}`);
    }
  }

  const easy = recent.filter((e) => e.mode === 'easy' && e.hints !== undefined);
  if (easy.length) {
    lines.push(`\n# Easiest mode, last ${days} days: right/answered`);
    ['alone', 'after seeing the clue', 'after the whole guide (counts as shown the answer)'].forEach((name, n) => { const list = easy.filter((e) => e.hints === n); if (list.length) lines.push(`${name}: ${list.filter((e) => e.correct).length}/${list.length}`); });
  }

  const stepped = recent.filter((e) => e.steps && e.mode !== 'find');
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

  for (const e of recent.filter((a) => !a.correct && a.mode !== 'find').slice(-MAX_MISSES)) {
    const [testId, number] = splitId(e.question), q = (testId === extraTest.id ? extraTest : loadTest(testId)).groups.flatMap((g) => g.questions).find((x) => x.n === number)!;
    lines.push([
      `${e.question} [${q.kind}] ${e.mode}, ${Math.round(e.seconds)}s, kind missed ${progress.skills[e.skill ?? skillOf(e.kind, e.part)]?.misses ?? 0}x`, q.text || '(Part 6)',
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
