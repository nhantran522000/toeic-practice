// From the question bank to the screens of a test, and which test to take next. Pure functions.
import { isListening, isSpeaking, isSw, partsOf } from './parts.ts';
import type { ExamQuestion, ListenTest, PartId, Screen, Section, SwPart, SwTest, Test, TestEntry } from './types.ts';

export interface Sources { reading?: Test; listening?: ListenTest; sw?: SwTest }
/** Which parts a test has questions for. */
export interface Candidate { id: string; title: string; parts: PartId[] }

export const splitId = (questionId: string): [test: string, rest: string] => {
  const i = questionId.lastIndexOf('-');
  return [questionId.slice(0, i), questionId.slice(i + 1)];
};
/** The question of Parts 5 to 7 with its solution. */
export function solutionOf(questionId: string, { reading }: Sources) {
  const n = Number(splitId(questionId)[1]);
  return n > 100 ? reading?.groups.flatMap((g) => g.questions).find((q) => q.n === n) : undefined;
}
const LISTEN_KINDS = { 1: 'Tả tranh', 2: 'Hỏi đáp', 3: 'Hội thoại', 4: 'Bài nói' };


export function buildScreens({ reading, listening, sw }: Sources, parts: PartId[]): Screen[] {
  const wanted = new Set(parts), screens: Screen[] = [];
  if (listening) {
    const media = (file: string) => `/media/${listening.id}/${file}`, id = (n: number) => `${listening.id}-${n}`;
    for (const q of listening.questions) {
      screens.push({
        key: id(q.n), test: listening.id, part: q.part, audio: media(q.audio), seconds: q.seconds, ...(q.image && { image: media(q.image) }),
        questions: [{ id: id(q.n), n: q.n, part: q.part, text: '', options: q.lines.map(() => ''), answer: q.answer, kind: LISTEN_KINDS[q.part] }],
      });
    }
    for (const talk of listening.talks) {
      screens.push({
        key: id(talk.questions[0].n), test: listening.id, part: talk.part, audio: media(talk.audio), seconds: talk.seconds ?? talk.lines.at(-1)?.[1], ...(talk.image && { image: media(talk.image) }),
        questions: talk.questions.map((q) => ({ id: id(q.n), n: q.n, part: talk.part, text: q.text, options: q.options, answer: q.answer, kind: LISTEN_KINDS[talk.part] })),
      });
    }
  }
  if (reading) {
    for (const g of reading.groups) {
      const questions = g.questions.map((q): ExamQuestion => ({ id: `${reading.id}-${q.n}`, n: q.n, part: g.part, text: q.text, options: q.options.map((o) => o[0]), answer: q.answer, kind: q.kind.replace(/\s*\(.*/, '') }));
      screens.push({ key: `${reading.id}-${questions[0].n}`, test: reading.id, part: g.part, ...(g.passage && { passage: g.passage }), questions });
    }
  }
  for (const item of sw?.items ?? []) {
    const id = `${sw!.id}-${item.part[0]}${item.n}`;
    screens.push({
      key: id, test: sw!.id, part: item.part, passage: item.context, ...(item.image && { image: `/media/${sw!.id}/${item.image}` }), ...(item.audio && { audio: `/media/${sw!.id}/${item.audio}` }),
      questions: [{ id, n: item.n, part: item.part, text: item.text, options: [], kind: '' }],
    });
  }
  const order = (s: Screen) => (isSw(s.part) ? (isSpeaking(s.part) ? 0 : 100) : 0) + s.questions[0].n;
  return screens.filter((s) => wanted.has(s.part)).sort((a, b) => order(a) - order(b));
}

/** Only the given questions, each with its whole passage or recording. */
export const practiceScreens = (screens: Screen[], ids: Set<string>): Screen[] =>
  screens.flatMap((s) => { const questions = s.questions.filter((q) => ids.has(q.id)); return questions.length ? [{ ...s, questions }] : []; });

export function candidatesFor(section: Section, index: TestEntry[], listening: ListenTest[], sw: SwTest[]): Candidate[] {
  if (section === 'SW') return sw.map((t) => ({ id: t.id, title: t.title, parts: [...new Set(t.items.map((i): PartId => i.part))] }));
  const tests = new Map<string, Candidate>();
  for (const t of listening) tests.set(t.id, { id: t.id, title: t.title, parts: [...new Set<PartId>([...t.questions.map((q) => q.part), ...t.talks.map((k) => k.part)])] });
  for (const t of index) {
    const entry = tests.get(t.id) ?? { id: t.id, title: t.title, parts: [] };
    tests.set(t.id, { ...entry, parts: [...entry.parts, ...([5, 6, 7] as const).filter((p) => t.counts[p])] });
  }
  return [...tests.values()];
}

/** A random unsolved test that has every wanted part; when all are solved, the one solved longest ago. */
export function pickTest(candidates: Candidate[], solved: Map<string, Map<PartId, number>>, parts: PartId[], random: () => number = Math.random): string | null {
  const usable = candidates.filter((c) => parts.every((p) => c.parts.includes(p)));
  if (!usable.length) return null;
  const isSolved = (c: Candidate) => parts.every((p) => solved.get(c.id)?.has(p)), fresh = usable.filter((c) => !isSolved(c));
  if (fresh.length) return fresh[Math.floor(random() * fresh.length)].id;
  const latest = (c: Candidate) => Math.max(...parts.map((p) => solved.get(c.id)!.get(p)!));
  return usable.reduce((a, b) => (latest(b) < latest(a) ? b : a)).id;
}

const READ_SECONDS: Partial<Record<PartId, number>> = { 5: 20, 6: 30, 7: 60 }, LISTEN_PAUSE: Partial<Record<PartId, number>> = { 1: 5, 2: 5, 3: 8, 4: 8 };
const LISTENING = 45 * 60, READING = 75 * 60, SPEAKING = 20 * 60, WRITE_SECONDS: Partial<Record<SwPart, number>> = { W1: 8 * 60 / 5, W6: 600, W8: 1800 };
/** Official times for a whole section, otherwise a fair share per question. Speaking is timed question by question. */
export function timeLimit(screens: Screen[], section: Section): number {
  const parts = new Set(screens.map((s) => s.part)), sum = (list: number[]) => Math.round(list.reduce((a, b) => a + b, 0));
  if (section === 'LR') {
    if (partsOf('LR').every((p) => parts.has(p)) && sum(screens.map((s) => s.questions.length)) >= 195) return LISTENING + READING;
    return sum(screens.map((s) => (isListening(s.part) ? (s.seconds ?? 30) + s.questions.length * LISTEN_PAUSE[s.part]! : s.questions.length * READ_SECONDS[s.part]!)));
  }
  const speaking = screens.filter((s) => isSpeaking(s.part)), writing = screens.filter((s) => !isSpeaking(s.part));
  return sum([speaking.length * (SPEAKING / 11), ...writing.map((s) => WRITE_SECONDS[s.part as SwPart]!)]);
}
