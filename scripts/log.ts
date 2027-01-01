// node scripts/log.ts [days] [email]   Summarise an account's log (default: 7 days; the email can be left out while there is only one account). Read-only.
import { openAccountLog, questionFinder } from '../lib/account-log.ts';
import { partName } from '../lib/parts.ts';
import { attemptsOf, currentFocus, dashboard, dayOf, mistakes } from '../lib/progress.ts';
import { story } from '../lib/story.ts';
import type { AnswerEvent, DraftEvent, ExamQuestion, LogEvent, RecallEvent, RedoEvent, Screen } from '../lib/types.ts';

const MAX_WRONG = 60, percent = (right: number, total: number) => `${right}/${total} (${Math.round((100 * right) / Math.max(1, total))}%)`;
type Find = (id: string) => { question: ExamQuestion; screen: Screen } | undefined;

export function summarise(events: LogEvent[], find: Find, days = 7, now = Date.now()) {
  const attempts = attemptsOf(events), since = now - days * 864e5, recent = attempts.filter((a) => a.t > since), data = dashboard(events, now), open = mistakes(events, dayOf(now)), focus = currentFocus(events);
  const lines = [
    `${attempts.length} answers, ${recent.length} in the last ${days} days. Focus: ${[...focus.LR, ...focus.SW].map(partName).join(', ')}.`,
    `Mistakes kept: ${open.length} (${[0, 1, 2, 3, 4].map((n) => `${open.filter((m) => m.streak === n).length} with ${n} right in a row`).join(', ')}). Waiting for a grade: ${data.waiting}.`,
    '\n# Submitted', ...data.tests.map((t) => `${dayOf(t.t)} ${t.test}: ${t.label}`),
    '\n# Tests: right/answered', ...data.parts.map((p) => `${partName(p.part)}: ${percent(p.right, p.total)}`),
    `\n# By part, last ${days} days`,
  ];
  for (const [part, list] of Map.groupBy(recent.filter((a) => a.correct !== null), (a) => a.part)) for (const mode of ['exam', 'practice'] as const) {
    const some = list.filter((a) => a.mode === mode);
    if (some.length) lines.push(`${partName(part)}, ${mode}: ${percent(some.filter((a) => a.correct).length, some.length)}`);
  }
  lines.push('\n# Kinds, all tests: wrong/answered');
  const kinds = [...Map.groupBy(attempts.filter((a) => a.mode === 'exam' && a.kind), (a) => `${partName(a.part)} ${a.kind}`)].map(([name, l]): [string, number, number] => [name, l.filter((a) => a.correct === false).length, l.length]);
  lines.push(...kinds.filter(([, wrong]) => wrong).sort((a, b) => b[1] - a[1]).map(([name, wrong, total]) => `${name}: ${wrong}/${total}`), `\n# Wrong answers, last ${days} days`);
  for (const e of events.filter((e) => (e.type === 'answer' || e.type === 'listen') && !e.correct && e.t > since).slice(-MAX_WRONG)) {
    if (e.type !== 'answer' && e.type !== 'listen') continue;
    const found = find(e.question), option = (i?: number | null) => (i == null ? 'nothing' : `${'ABCD'[i]} ${found?.question.options[i] ?? ''}`.trim());
    lines.push(`${dayOf(e.t)} ${e.question} ${e.type === 'answer' ? `[${e.kind}] ` : ''}${Math.round(e.seconds)}s | ${found?.question.text || partName(e.part)} | chose ${option(e.choice)} | answer ${option(found?.question.answer)}`);
  }
  const forgotten = [...Map.groupBy(events.filter((e): e is RecallEvent => e.type === 'recall' && !e.known && e.t > since), (e) => e.word)].sort((a, b) => b[1].length - a[1].length);
  if (forgotten.length) lines.push(`\n# Words not remembered, last ${days} days`, ...forgotten.map(([word, l]) => `${word}${l.length > 1 ? ` x${l.length}` : ''}`));
  const again = events.filter((e): e is RedoEvent & { choice: number } => e.type === 'redo' && e.choice !== null && e.t > since);
  if (again.length) lines.push(`\n# Tried again on the results page, last ${days} days: right ${again.filter((e) => e.correct).length}/${again.length}`, ...again.map((e) => `${e.question} ${e.correct ? 'right' : 'WRONG'}, chose ${'ABCD'[e.choice]}`));
  for (const draft of events.filter((e): e is DraftEvent => e.type === 'draft' && e.t > since && Boolean(e.trace))) {
    const answers = events.filter((e): e is AnswerEvent => e.type === 'answer' && e.attempt === draft.attempt);
    if (answers.length) lines.push(`\n# What happened in ${draft.test}, ${dayOf(draft.t)}`, ...answers.map((a) => story(a, draft, find(a.question)?.screen.key ?? '')));
  }
  return lines.join('\n');
}

if (process.argv[1] === import.meta.filename) {
  const log = openAccountLog(process.argv[3]);
  console.log(`${log.name}\n${summarise(log.events, questionFinder(), Number(process.argv[2]) || 7)}`);
  log.close();
}
