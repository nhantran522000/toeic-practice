// Vocabulary: dictionary lookups and the daily warm-up. Pure functions, no DOM.
import { splitUnits } from './grading.ts';
import { INTERVALS, addDays, dayOf } from './rules.ts';
import type { LogEvent, Question } from './types.ts';

/** Meanings by lower-case word, most useful first, such as "n · ngân sách". */
export type Dictionary = Record<string, string[]>;
export interface Card { word: string; sentence: string; meanings: string[] }
interface WordState { level: number; due: string; mastered: boolean; sentence: string }

export const WORDS_PER_DAY = 8;
const LONGEST_SENTENCE = 240;
export const WORD = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;

export function lookUp(dictionary: Dictionary, word: string): string[] {
  const key = word.toLowerCase().replace(/’/g, "'"), find = (k: string) => (Object.hasOwn(dictionary, k) ? dictionary[k] : undefined);
  return find(key) ?? find(key.replace(/'s?$/, '')) ?? key.split('-').flatMap((part) => (key.includes('-') ? find(part)?.slice(0, 1).map((m) => `${part}: ${m}`) ?? [] : []));
}
/** The sentence around a word, to remember it by. */
export function sentenceWith(text: string, word: string): string {
  const [from, to] = splitUnits(text, 'sentence').find(([a, b]) => text.slice(a, b).includes(word)) ?? [0, 0], sentence = text.slice(from, to).trim();
  return sentence.length <= LONGEST_SENTENCE ? sentence : '';
}

/** A looked-up word is due the next day. It is learned after being remembered in three rounds; forgetting starts it over. */
export function wordStates(events: LogEvent[]): Map<string, WordState> {
  const states = new Map<string, WordState>();
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (e.type !== 'lookup' && e.type !== 'word') continue;
    const today = dayOf(e.t), state = states.get(e.word), sentence = e.sentence || state?.sentence || '';
    if (e.type === 'lookup' ? !e.found : e.known && state && today < state.due) continue;
    if (e.type === 'lookup' || !e.known) states.set(e.word, { level: 0, due: addDays(today, INTERVALS[0]), mastered: false, sentence });
    else {
      const level = (state?.level ?? 0) + 1;
      states.set(e.word, { level, due: addDays(today, INTERVALS[level] ?? 0), mastered: level === INTERVALS.length, sentence });
    }
  }
  return states;
}

/** Content words that were the answer to a question, shown in the completed sentence. */
export function answerWord(question: Question): Card | null {
  const [word, pos, meaning] = question.options[question.answer];
  if (!/^[A-Za-z]{4,}$/.test(word) || !/^(n|v|adj|adv)\b/.test(pos) || !/_{3,}|-{5,}/.test(question.text)) return null;
  return { word: word.toLowerCase(), sentence: question.text.replace(/_{3,}|-{5,}/, word), meanings: [`${pos} · ${meaning}`] };
}

/** Today's cards: words that are due, then answers to the questions given (most important first). */
export function warmUp(events: LogEvent[], questions: Question[], dictionary: Dictionary, today: string): Card[] {
  const states = wordStates(events), done = new Set(events.flatMap((e) => (e.type === 'word' && dayOf(e.t) === today ? e.word : [])));
  const cards: Card[] = [...states].filter(([, s]) => !s.mastered && s.due <= today).sort(([, a], [, b]) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
    .map(([word, s]) => ({ word, sentence: s.sentence, meanings: lookUp(dictionary, word) }));
  for (const q of questions) {
    const card = answerWord(q);
    if (card && !states.has(card.word) && !cards.some((c) => c.word === card.word)) cards.push(card);
  }
  return cards.filter((c) => c.meanings.length && !done.has(c.word)).slice(0, Math.max(0, WORDS_PER_DAY - done.size));
}
