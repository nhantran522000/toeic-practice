// The words to review: the options of missed vocabulary questions. Worked out from the log, like all progress.
import { GAPS, STREAK, attemptsOf, dayAfter, dayOf, type Attempt, type Mistake } from './progress.ts';
import { solutionOf, splitId, type Sources } from './screens.ts';
import type { LogEvent, PartId, RecallEvent } from './types.ts';

export const WORDS = 5; // words at the start of one practice round
const VOCABULARY = 'Từ vựng';
/** `answer`: was the right answer of a missed question, which also gives the `sentence`. `next`: the day it is due, empty for now. */
export interface Word { word: string; partOfSpeech: string; meaning: string; sentence?: string; answer: boolean; streak: number; last: number; next: string }
interface State extends Word { looked: boolean; finished: boolean }

export const vocabularyMisses = (events: LogEvent[], parts: PartId[]): Attempt[] => attemptsOf(events).filter((a) => a.correct === false && a.kind === VOCABULARY && parts.includes(a.part));

/** `sources`: the tests the missed questions come from. Questions that are not in them are skipped. */
export function wordsToLearn(events: LogEvent[], sources: Map<string, Sources>, parts: PartId[]): Word[] {
  const words = new Map<string, State>(), misses = vocabularyMisses(events, parts), recalls = events.filter((e): e is RecallEvent => e.type === 'recall');
  for (const e of [...misses, ...recalls].sort((a, b) => a.t - b.t)) {
    if ('known' in e) look(words.get(e.word), e);
    else miss(words, e, sources.get(splitId(e.question)[0]));
  }
  return [...words.values()].filter((w) => !w.finished).map(({ word, partOfSpeech, meaning, sentence, answer, streak, last, next }) => ({ word, partOfSpeech, meaning, sentence, answer, streak, last, next }));
}
function miss(words: Map<string, State>, { question, part }: Attempt, source?: Sources) {
  const solution = source && solutionOf(question, source);
  solution?.options.forEach(([text, partOfSpeech, meaning], i) => {
    const word = text.toLowerCase(), answer = i === solution.answer, known = words.get(word);
    if (known && !answer) return;
    const state = known ?? { word, answer, streak: 0, last: 0, next: '', looked: false, finished: false };
    const sentence = answer && part === 5 ? solution.text.replace(/_{2,}/, text) : undefined;
    words.set(word, { ...state, partOfSpeech, meaning, sentence, answer, ...(state.finished && { finished: false, streak: 0, next: '' }) });
  });
}
function look(state: State | undefined, { t, known }: RecallEvent) {
  const day = dayOf(t);
  if (!state || state.finished || day < state.next) return;
  const first = !state.looked;
  Object.assign(state, { looked: true, last: t });
  if (!known) Object.assign(state, { streak: 0, next: dayAfter(day, 1) });
  else if ((first && !state.answer) || ++state.streak === STREAK) state.finished = true;
  else state.next = dayAfter(day, GAPS[state.streak - 1]);
}
/** The words of the next round: answers of missed questions first, then the ones left alone longest. */
export const nextWords = (list: Word[], today: string): Word[] => list.filter((w) => today >= w.next).sort((a, b) => Number(b.answer) - Number(a.answer) || a.last - b.last).slice(0, WORDS);
/** Leaves out questions whose answer is one of these words or was looked at today: answering them would only take short-term memory. */
export function unspoiled(list: Mistake[], words: Word[], events: LogEvent[], sources: Map<string, Sources>, today: string): Mistake[] {
  const seen = new Set([...words.map((w) => w.word), ...events.flatMap((e) => (e.type === 'recall' && dayOf(e.t) === today ? e.word : []))]);
  return list.filter(({ question }) => {
    const source = sources.get(splitId(question)[0]), solution = source && solutionOf(question, source);
    return !solution || !seen.has(solution.options[solution.answer][0].toLowerCase());
  });
}
