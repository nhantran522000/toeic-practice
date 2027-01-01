// The nightly feedback: which work has none yet, what the model is told, and which replies are refused. Pure functions.
import { splitId } from './screens.ts';
import type { AnswerEvent, FeedbackEvent, LogEvent, TestEntry } from './types.ts';

const TRIES = 3, HOUR = 3600e3, NOT_COUNTED = new Set(['easy', 'find']); // answered with help, or another task
/** One attempt at a test, an exercise or a practice round. `t`: when it was handed in. */
export interface Work { attempt: string; title: string; t: number; answers: AnswerEvent[] }

export const lastMidnight = (now: number) => new Date(now).setHours(0, 0, 0, 0);

/** Work handed in before the given time that no feedback has covered, oldest first. Feedback names its attempts, so work that syncs late is not lost; feedback without names covers all that came before it. */
export function freshWork(events: LogEvent[], index: TestEntry[], before: number): Work[] {
  const given = events.filter((e): e is FeedbackEvent => e.type === 'feedback'), covered = new Set(given.flatMap((e) => e.attempts ?? []));
  const since = Math.max(0, ...given.filter((e) => !e.attempts).map((e) => e.t));
  return allWork(events, index).filter((w) => w.t > since && w.t < before && !covered.has(w.attempt));
}
export function allWork(events: LogEvent[], index: TestEntry[]): Work[] {
  const answers = events.filter((e): e is AnswerEvent => e.type === 'answer' && !NOT_COUNTED.has(e.mode));
  return [...Map.groupBy(answers, (e) => e.attempt)].map(([attempt, list]) => ({ attempt, title: titleOf(list, index), t: Math.max(...list.map((e) => e.t)), answers: list })).sort((a, b) => a.t - b.t);
}
function titleOf(answers: AnswerEvent[], index: TestEntry[]) {
  const tests = new Set(answers.map((e) => splitId(e.question)[0])), [id] = tests, entry = tests.size === 1 ? index.find((t) => t.id === id) : undefined;
  return answers[0].mode === 'practice' && !entry?.exercise ? 'Luyện tập' : (entry?.title ?? id);
}

/** The score, worked out here so that a model cannot get it wrong. */
export const resultLines = (work: Work[]) => [...Map.groupBy(work, (w) => w.title)].map(([title, list]) => {
  const answers = list.flatMap((w) => w.answers), right = answers.filter((e) => e.correct).length, blank = answers.filter((e) => e.choice === null).length;
  return `${title}: đúng ${right}/${answers.length}, sai ${answers.length - right - blank}, bỏ trống ${blank}.`;
}).join('\n');

/** `failures`: when the earlier tries failed. */
export const mayTry = (failures: number[], now: number) => failures.filter((t) => t >= lastMidnight(now)).length < TRIES && failures.every((t) => now - t >= HOUR);
