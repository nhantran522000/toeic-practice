// Everything the app knows about the learner is worked out from the event log, so devices that share a log agree.
import { ALL_PARTS, isSw, partName, partsOf } from './parts.ts';
import type { AnswerEvent, DraftEvent, FeedbackEvent, GradeEvent, LogEvent, Mode, PartId, ResponseEvent, Section, SettingsEvent } from './types.ts';

export const STREAK = 5; // right answers in a row, on different days, that clear a mistake
export const GAPS = [1, 3, 7, 14]; // days of rest after each right answer but the last
export const ROUND = 5; // questions in one practice round
const CHART_DAYS = 14, MIN_FOR_ADVICE = 10;

export const dayOf = (time: number | Date) => {
  const d = new Date(time), pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const dayAfter = (day: string, n: number) => {
  const [year, month, date] = day.split('-').map(Number);
  return dayOf(new Date(year, month - 1, date + n));
};

/** `correct` is null while a reply waits for its grade. */
export interface Attempt { question: string; part: PartId; t: number; correct: boolean | null; kind: string; mode: Mode; attempt: string }
const NOT_COUNTED = new Set(['easy', 'find']); // answered with help, or another task
const RETIRED = 'extra-'; // questions that are no longer in the question bank

export function gradesOf(events: LogEvent[]): Map<string, GradeEvent> {
  const grades = new Map<string, GradeEvent>();
  for (const e of events) if (e.type === 'grade' && e.t >= (grades.get(e.response)?.t ?? 0)) grades.set(e.response, e);
  return grades;
}
export const isEmpty = (e: ResponseEvent) => !e.text && !e.recording;

export function attemptsOf(events: LogEvent[]): Attempt[] {
  const grades = gradesOf(events), seen = new Set<string>(), list: Attempt[] = [];
  for (const e of events) {
    if ((e.type !== 'answer' && e.type !== 'listen' && e.type !== 'response') || seen.has(e.id) || e.question.startsWith(RETIRED)) continue;
    seen.add(e.id);
    if (e.type === 'answer' && NOT_COUNTED.has(e.mode)) continue;
    const mode = e.type === 'listen' || e.mode === 'exam' || e.mode === 'steps' ? 'exam' : 'practice';
    const correct = e.type !== 'response' ? e.correct : isEmpty(e) ? false : (grades.get(e.id)?.passed ?? null);
    list.push({ question: e.question, part: e.part, t: e.t, correct, kind: e.type === 'answer' ? e.kind.replace(/\s*\(.*/, '') : '', mode, attempt: e.attempt });
  }
  return list.sort((a, b) => a.t - b.t || (a.question < b.question ? -1 : 1));
}

/** `streak`: right answers in a row, on different days. `due`: has rested long enough to be practised today. `waiting`: the last reply has no grade yet. */
export interface Mistake { question: string; part: PartId; kind: string; streak: number; last: number; due: boolean; waiting: boolean }

export function mistakes(events: LogEvent[], today: string): Mistake[] {
  const open = new Map<string, Mistake & { counted: string; next: string }>();
  for (const a of attemptsOf(events)) {
    if (a.part === 'S1') continue; // reading aloud is about pronunciation, which nobody grades here
    const item = open.get(a.question);
    if (a.correct === false) { open.set(a.question, { question: a.question, part: a.part, kind: a.kind || item?.kind || '', streak: 0, last: a.t, due: true, waiting: false, counted: '', next: '' }); continue; }
    if (!item) continue;
    item.last = a.t;
    item.waiting = a.correct === null;
    if (a.correct && item.counted !== dayOf(a.t)) {
      item.counted = dayOf(a.t);
      if (++item.streak === STREAK) open.delete(a.question);
      else item.next = dayAfter(item.counted, GAPS[item.streak - 1]);
    }
  }
  return [...open.values()].map(({ question, part, kind, streak, last, waiting, next }) => ({ question, part, kind, streak, last, waiting, due: !waiting && today >= next }));
}
/** The next practice round: the questions left alone longest. */
export const nextRound = (list: Mistake[], parts: PartId[]) => list.filter((m) => m.due && parts.includes(m.part)).sort((a, b) => a.last - b.last).slice(0, ROUND);

/** What a practice round holds, such as `5 từ, 3 câu`. */
export const roundText = (words: number, questions: number) => [words && `${words} từ`, questions && `${questions} câu`].filter(Boolean).join(', ');

/** When each part of each test was last submitted. */
export function solvedParts(events: LogEvent[]): Map<string, Map<PartId, number>> {
  const solved = new Map<string, Map<PartId, number>>();
  for (const e of events) {
    if (e.type !== 'submit') continue;
    const parts = e.parts ?? (e.part === 'all' ? [5, 6, 7] as PartId[] : e.part ? [e.part] : []), test = solved.get(e.test) ?? new Map<PartId, number>();
    for (const p of parts) test.set(p, Math.max(e.t, test.get(p) ?? 0));
    solved.set(e.test, test);
  }
  return solved;
}

export type Focus = Record<Section, PartId[]>;
export function currentFocus(events: LogEvent[]): Focus {
  const saved = events.filter((e): e is SettingsEvent => e.type === 'settings').reduce<SettingsEvent | undefined>((a, b) => (a && a.t > b.t ? a : b), undefined);
  const pick = (section: Section) => { const parts = partsOf(section).filter((p) => saved?.[section].includes(p)); return parts.length ? parts : partsOf(section); };
  return { LR: pick('LR'), SW: pick('SW') };
}
/** The paused test of a section. Drafts from before the four-skill version have no section and can't be continued. */
export function openDraft(events: LogEvent[], section: Section): (DraftEvent & { section: Section; parts: PartId[] }) | undefined {
  const closed = new Set(events.flatMap((e) => (e.type === 'submit' ? e.attempt : [])));
  const drafts = events.filter((e): e is DraftEvent & { section: Section; parts: PartId[] } => e.type === 'draft' && e.section === section && !e.discarded && !closed.has(e.attempt));
  return drafts.sort((a, b) => b.t - a.t)[0];
}

export interface DashboardData {
  feedback?: FeedbackEvent;
  advice: string[];
  days: { day: string; count: number }[];
  parts: { part: PartId; right: number; total: number }[];
  /** Submitted tests, oldest first. `percent` is missing for Speaking and Writing, which have no single score. */
  tests: { attempt: string; test: string; t: number; percent?: number; label: string }[];
  mistakes: { part: PartId; count: number; kinds: [kind: string, count: number][] }[];
  waiting: number;
}
/** `round`: the size of the next practice round, which depends on the question bank. */
export function dashboard(events: LogEvent[], now: number, round?: { words: number; questions: number }): DashboardData {
  const attempts = attemptsOf(events), today = dayOf(now), focus = currentFocus(events), inFocus = (p: PartId) => focus.LR.includes(p) || focus.SW.includes(p);
  const byFocus = (a: { part: PartId }, b: { part: PartId }) => Number(inFocus(b.part)) - Number(inFocus(a.part)) || ALL_PARTS.indexOf(a.part) - ALL_PARTS.indexOf(b.part);
  const perDay = Map.groupBy(attempts, (a) => dayOf(a.t)), noon = new Date(now).setHours(12, 0, 0, 0);
  const days = Array.from({ length: CHART_DAYS }, (_, i) => { const day = dayOf(new Date(noon).setDate(new Date(noon).getDate() - (CHART_DAYS - 1 - i))); return { day, count: perDay.get(day)?.length ?? 0 }; });
  const parts = [...Map.groupBy(attempts.filter((a) => a.correct !== null && a.mode === 'exam'), (a) => a.part)].map(([part, list]) => ({ part, right: list.filter((a) => a.correct).length, total: list.length })).sort(byFocus);
  const graded = gradesOf(events), replies = events.filter((e) => e.type === 'response' && !isEmpty(e)), ungraded = replies.filter((e) => !graded.has(e.id));
  const tests = events.flatMap((e) => {
    if (e.type !== 'submit' || e.style === 'easy' || !e.total) return [];
    const base = { attempt: e.attempt, test: e.test, t: e.t };
    if (e.section !== 'SW') return { ...base, percent: Math.round((100 * e.correct) / e.total), label: `${e.correct}/${e.total}` };
    const left = ungraded.filter((r) => r.attempt === e.attempt).length;
    return { ...base, label: left ? `chờ chấm ${left} câu` : 'đã chấm' };
  }).sort((a, b) => a.t - b.t);
  const open = mistakes(events, today);
  const grouped = [...Map.groupBy(open, (m) => m.part)].map(([part, list]) => ({ part, count: list.length, kinds: [...Map.groupBy(list.filter((m) => m.kind), (m) => m.kind)].map(([kind, l]): [string, number] => [kind, l.length]).sort((a, b) => b[1] - a[1]) })).sort(byFocus);
  const waiting = ungraded.length;
  const feedback = events.filter((e): e is FeedbackEvent => e.type === 'feedback').sort((a, b) => b.t - a.t)[0];
  return { feedback, advice: adviceFor(parts, open, focus, waiting, round), days, parts, tests, mistakes: grouped, waiting };
}

function adviceFor(parts: DashboardData['parts'], open: Mistake[], focus: Focus, waiting: number, next?: { words: number; questions: number }): string[] {
  const advice: string[] = [], round = next ? roundText(next.words, next.questions) : roundText(0, nextRound(open, [...focus.LR, ...focus.SW]).length);
  if (round) advice.push(`Vào Luyện đề, bấm Luyện tập: ${round} đang chờ.`);
  const weakest = parts.filter((p) => p.total >= MIN_FOR_ADVICE).sort((a, b) => a.right / a.total - b.right / b.total)[0];
  if (weakest && weakest.right < weakest.total * 0.8) {
    const alone = focus[isSw(weakest.part) ? 'SW' : 'LR'].length === 1 && focus[isSw(weakest.part) ? 'SW' : 'LR'][0] === weakest.part;
    advice.push(`${partName(weakest.part)} đúng ${Math.round((100 * weakest.right) / weakest.total)}%, thấp nhất. ${alone ? 'Bạn đang tập trung đúng phần này.' : `Vào Cài đặt, chọn riêng ${partName(weakest.part)}.`}`);
  }
  if (waiting) advice.push(`${waiting} câu Speaking, Writing đang chờ chấm. Nhắn Claude chấm giúp.`);
  return advice.length ? advice : ['Làm một đề để app có số liệu.'];
}
/** Answers of one submitted attempt. */
export const answersOf = (events: LogEvent[], attempt: string) => events.filter((e): e is AnswerEvent | ResponseEvent => (e.type === 'answer' || e.type === 'response') && e.attempt === attempt);
