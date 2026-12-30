// node scripts/log.ts [days] [email]   Summarise an account's log (default: 7 days; the email can be left out while there is only one account). Read-only.
import { openAccountLog, readBank } from '../lib/account-log.ts';
import { ALL_PARTS, partName } from '../lib/parts.ts';
import { attemptsOf, currentFocus, dashboard, dayOf, mistakes } from '../lib/progress.ts';
import { buildScreens, splitId } from '../lib/screens.ts';
import type { ExamQuestion, ListenTest, LogEvent, Screen, SwTest, Test } from '../lib/types.ts';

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
  return lines.join('\n');
}

if (process.argv[1] === import.meta.filename) {
  const log = openAccountLog(process.argv[3]), screens = new Map<string, Screen[]>(), listening = readBank<ListenTest[]>('listening') ?? [], sw = readBank<SwTest[]>('sw') ?? [];
  const find: Find = (id) => {
    const [test] = splitId(id), list = screens.get(test) ?? buildScreens({ reading: readBank<Test>(test), listening: listening.find((t) => t.id === test), sw: sw.find((t) => t.id === test) }, ALL_PARTS);
    screens.set(test, list);
    for (const screen of list) { const question = screen.questions.find((q) => q.id === id); if (question) return { question, screen }; }
  };
  console.log(`${log.name}\n${summarise(log.events, find, Number(process.argv[2]) || 7)}`);
  log.close();
}
