// Marking a finished test. Nothing here runs before the learner submits.
import { isListening, isSw } from './parts.ts';
import type { AnswerEvent, LogEvent, Mode, PartId, Reply, ResponseEvent, Screen, Section } from './types.ts';

export interface RunInfo { attempt: string; test: string; section: Section; parts: PartId[]; mode: Mode; device: string; t: number; seconds: number }
export const isBlank = (reply?: Reply) => !reply || ('text' in reply && !reply.text.trim());

/** One event per question, and for a test one more that closes it. `times`: seconds spent on each screen, by its key. */
export function gradeRun(screens: Screen[], answers: Record<string, Reply>, times: Record<string, number>, run: RunInfo): LogEvent[] {
  const base = { t: run.t, device: run.device, attempt: run.attempt };
  const events = screens.flatMap((s) => s.questions.map((q): AnswerEvent | ResponseEvent => {
    const reply = answers[q.id], seconds = Math.round(((times[s.key] ?? 0) / s.questions.length) * 10) / 10, id = `${run.attempt}-${q.id}`;
    if (isSw(q.part)) return { ...base, id, type: 'response', mode: run.mode, question: q.id, part: q.part, seconds, ...(!isBlank(reply) && (reply as { text: string } | { recording: string })) };
    const choice = reply && 'choice' in reply ? reply.choice : null;
    return { ...base, id, type: 'answer', mode: run.mode, question: q.id, part: q.part, kind: q.kind, choice, correct: choice === q.answer, seconds };
  }));
  if (run.mode === 'practice') return events;
  const correct = events.filter((e) => e.type === 'answer' && e.correct).length;
  return [...events, { ...base, id: `submit-${run.attempt}`, type: 'submit', test: run.test, section: run.section, parts: run.parts, correct, total: events.length, seconds: Math.round(run.seconds) }];
}

/** A rough 10-990 score. The real conversion differs for every test. */
export function estimate(listening: number, reading: number) {
  const l = listening >= 96 ? 495 : listening === 0 ? 5 : 5 * listening + (listening > 75 ? 15 : 10), r = Math.max(5, 5 * (reading - 1));
  return l + r;
}
/** Right answers in Listening and Reading, when all 200 questions were answered in this attempt. */
export function fullTestScore(answers: AnswerEvent[]) {
  if (answers.length !== 200) return null;
  const right = (listening: boolean) => answers.filter((e) => e.correct && isListening(e.part) === listening).length;
  return estimate(right(true), right(false));
}
