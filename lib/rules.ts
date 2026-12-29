// Progress rules. Everything is derived from the event log, so two devices that merge
// their logs always reach the same state.
import type { AnswerEvent, DraftEvent, LogEvent, Part } from './types.ts';

export const INTERVALS = [1, 3, 7]; // days until the next round after 0, 1, 2 passed rounds
export const ROUND = 2; // fresh questions to answer correctly, without a miss, to pass a round
export const DAILY_LIMIT = 6; // fresh questions per day
export const FAST_SECONDS = 30; // Part 5 questions in the final round must be answered within this time

export interface SkillState { level: number; streak: number; due: string; misses: number; mastered: boolean }
export interface PartScore { attempt: string; correct: number; total: number; seconds: number }
export interface TestState { parts: Record<string, PartScore>; answered: Set<string>; mastered: boolean }
export interface Progress {
  /** Kinds of question missed at least once, by `skillOf`. */
  skills: Record<string, SkillState>;
  /** Missed test questions whose skill has not been mastered since. */
  openMisses: Record<string, string>;
  seen: Set<string>;
  tests: Record<string, TestState>;
  drafts: DraftEvent[];
}

/** Parts 5 and 6 test the same grammar and vocabulary, so they share skills. */
export const skillOf = (kind: string, part: Part) => `${part === 7 ? 'reading' : 'grammar'}|${kind}`;
export const skillName = (skill: string) => skill.slice(skill.indexOf('|') + 1);
export const baseKind = (kind: string) => kind.replace(/\s*\(.*/, '');

export const splitId = (questionId: string): [string, number] => {
  const i = questionId.lastIndexOf('-');
  return [questionId.slice(0, i), Number(questionId.slice(i + 1))];
};

export const dayOf = (time: number | Date) => {
  const d = new Date(time), pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const addDays = (day: string, count: number) => {
  const [y, m, d] = day.split('-').map(Number);
  return dayOf(new Date(y, m - 1, d + count, 12));
};

export function computeProgress(events: LogEvent[]): Progress {
  const log = [...new Map(events.map((e) => [e.id, e])).values()].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  const submitted = new Set(log.filter((e) => e.type === 'submit').map((e) => e.attempt));
  const progress: Progress = { skills: {}, openMisses: {}, seen: new Set(), tests: {}, drafts: [] };

  for (const e of log) {
    if (e.type === 'draft') {
      if (!e.discarded && !submitted.has(e.attempt)) progress.drafts.push(e);
    } else if (e.type === 'answer') {
      progress.seen.add(e.question);
      if (e.mode === 'exam' || e.mode === 'steps') recordTestAnswer(progress.tests, e, submitted);
      recordSkill(progress, e);
    } else if (e.type === 'play' && e.game === 'duel') progress.seen.add(e.item);
  }

  const unfinished = new Set(Object.keys(progress.openMisses).map((q) => splitId(q)[0]));
  for (const [id, test] of Object.entries(progress.tests)) test.mastered = test.answered.size === 100 && !unfinished.has(id);
  progress.drafts.sort((a, b) => b.t - a.t);
  return progress;
}

function recordTestAnswer(tests: Progress['tests'], e: AnswerEvent, submitted: Set<string>) {
  const test = (tests[splitId(e.question)[0]] ??= { parts: {}, answered: new Set(), mastered: false });
  test.answered.add(e.question);
  if (e.mode === 'steps' && !submitted.has(e.attempt)) return; // unfinished step-by-step runs have no score yet
  let part = test.parts[e.part];
  if (part?.attempt !== e.attempt) part = test.parts[e.part] = { attempt: e.attempt, correct: 0, total: 0, seconds: 0 };
  part.total++;
  part.correct += e.correct ? 1 : 0;
  part.seconds += e.seconds;
}

function recordSkill({ skills, openMisses }: Progress, e: AnswerEvent) {
  if (e.mode === 'retry' || e.mode === 'find' || e.mode === 'easy') return;
  const today = dayOf(e.t), skill = e.skill ?? skillOf(e.kind, e.part), state = skills[skill];
  if (!e.correct) {
    skills[skill] = { level: 0, streak: 0, due: addDays(today, INTERVALS[0]), misses: (state?.misses || 0) + 1, mastered: false };
    if (e.mode !== 'similar') openMisses[e.question] = skill;
    return;
  }
  // Only fresh questions count: a repeated one may be remembered rather than understood.
  if (e.mode !== 'similar' || !state || state.mastered || today < state.due) return;
  if (state.level === 2 && e.part === 5 && e.seconds > FAST_SECONDS) {
    state.streak = 0;
    state.due = addDays(today, INTERVALS[2]);
    return;
  }
  if (++state.streak < ROUND) return;
  state.streak = 0;
  state.level++;
  if (state.level < INTERVALS.length) { state.due = addDays(today, INTERVALS[state.level]); return; }
  state.mastered = true;
  for (const [question, of] of Object.entries(openMisses)) if (of === skill) delete openMisses[question];
}

export interface DailyPlan { rounds: { skill: string; count: number }[]; total: number; waiting: number }

/** What to practise today, within the daily limit: oldest first, alternating grammar and reading. `waiting` counts due skills left for another day. */
export function dailyPlan(progress: Progress, events: LogEvent[], today: string): DailyPlan {
  const due = Object.entries(progress.skills).filter(([, s]) => !s.mastered && s.due <= today).sort(([, a], [, b]) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  const { reading = [], grammar = [] } = Object.groupBy(due, ([skill]) => (skill.startsWith('reading|') ? 'reading' : 'grammar'));
  const mixed = due.flatMap((_, i) => [grammar[i], reading[i]].filter(Boolean)), rounds: DailyPlan['rounds'] = [];
  let left = DAILY_LIMIT - events.filter((e) => e.type === 'answer' && e.mode === 'similar' && dayOf(e.t) === today).length, total = 0;
  for (const [skill, state] of mixed) {
    const count = Math.min(ROUND - state.streak, left);
    if (count <= 0) break;
    rounds.push({ skill, count });
    left -= count;
    total += count;
  }
  return { rounds, total, waiting: due.length - rounds.length };
}
