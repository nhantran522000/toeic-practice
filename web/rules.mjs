// Progress rules. Everything is derived from the event log, so two devices that merge
// their logs always reach the same state.
export const INTERVALS = [1, 3, 7]; // days until the next review after 0, 1, 2 correct reviews
export const FAST_SECONDS = 30; // the final Part 5 review must be answered within this time

export const splitId = (questionId) => {
  const i = questionId.lastIndexOf('-');
  return [questionId.slice(0, i), Number(questionId.slice(i + 1))];
};

export const dayOf = (time) => {
  const d = new Date(time), pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const addDays = (day, count) => {
  const [y, m, d] = day.split('-').map(Number);
  return dayOf(new Date(y, m - 1, d + count, 12));
};

/**
 * @returns {{
 *   questions: Record<string, {level: number, due: string, misses: number, mastered: boolean}>,
 *   tests: Record<string, {parts: Record<string, {attempt, correct, total, seconds}>, answered: Set<string>, mastered: boolean}>,
 *   drafts: object[],
 * }}
 */
export function computeProgress(events) {
  const log = [...new Map(events.map((e) => [e.id, e])).values()].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  const submitted = new Set(log.filter((e) => e.type === 'submit').map((e) => e.attempt));
  const questions = {}, tests = {}, drafts = [];

  for (const e of log) {
    if (e.type === 'draft') {
      if (!e.discarded && !submitted.has(e.attempt)) drafts.push(e);
    } else if (e.type === 'answer') {
      if (e.mode === 'exam' || e.mode === 'steps') recordTestAnswer(tests, e, submitted);
      recordReview(questions, e);
    }
  }

  for (const [id, test] of Object.entries(tests)) {
    test.mastered = test.answered.size === 100 && Object.entries(questions).every(([q, state]) => splitId(q)[0] !== id || state.mastered);
  }
  return { questions, tests, drafts: drafts.sort((a, b) => b.t - a.t) };
}

function recordTestAnswer(tests, e, submitted) {
  const test = (tests[splitId(e.question)[0]] ??= { parts: {}, answered: new Set() });
  test.answered.add(e.question);
  if (e.mode === 'steps' && !submitted.has(e.attempt)) return; // unfinished step-by-step runs have no score yet
  let part = test.parts[e.part];
  if (part?.attempt !== e.attempt) part = test.parts[e.part] = { attempt: e.attempt, correct: 0, total: 0, seconds: 0 };
  part.total++;
  part.correct += e.correct ? 1 : 0;
  part.seconds += e.seconds;
}

function recordReview(questions, e) {
  const today = dayOf(e.t), state = questions[e.question];
  if (!e.correct) {
    questions[e.question] = { level: 0, due: addDays(today, INTERVALS[0]), misses: (state?.misses || 0) + 1, mastered: false };
    return;
  }
  // Immediate retries and answers given before the due day do not count.
  if (!state || state.mastered || e.mode === 'retry' || today < state.due) return;
  if (state.level === 2 && e.part === 5 && e.seconds > FAST_SECONDS) {
    state.due = addDays(today, INTERVALS[2]);
    return;
  }
  state.level++;
  if (state.level === INTERVALS.length) state.mastered = true;
  else state.due = addDays(today, INTERVALS[state.level]);
}

export const dueQuestions = (progress, today) =>
  Object.entries(progress.questions)
    .filter(([, s]) => !s.mastered && s.due <= today)
    .sort(([, a], [, b]) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
    .map(([id]) => id);
