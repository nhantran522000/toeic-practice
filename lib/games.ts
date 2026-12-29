// Short, untimed games made from the question bank. They build recognition only: playing never
// counts towards mastering a kind of question or a word. Pure functions, no DOM.
import { countWords } from './practice.ts';
import { baseKind, computeProgress, skillName, skillOf } from './rules.ts';
import type { LogEvent, PlayEvent, Question, Test } from './types.ts';
import { answerWord, lookUp, wordStates, type Dictionary } from './words.ts';

export const PAIRS = 5, DUELS = 5, PIECES = 9;
const RESERVE = 20; // kinds with fewer unseen questions are kept for real practice
const POOL = 40; // look no further than this many candidates per kind, so the next tests stay fresh
const RAISE_AFTER = 20, RAISE_AT = 0.85;

export interface Pair { word: string; meaning: string; sentence: string }
export interface Duel { id: string; question: Question; options: number[] }

/** "n · ngân sách, ngân quỹ; túi" becomes "ngân sách". Empty when nothing short is left. */
export function shortMeaning(line: string): string {
  const text = line.replace(/^.*?·\s*/, '').replace(/\([^)]*\)/g, '').split(/[;,(]/)[0].replace(/\s+/g, ' ').trim();
  return text.length <= 32 && /\p{L}/u.test(text) ? text[0].toLowerCase() + text.slice(1) : '';
}
const plays = (events: LogEvent[], game: PlayEvent['game']) => events.filter((e): e is PlayEvent => e.type === 'play' && e.game === game).sort((a, b) => a.t - b.t);

/** Five words that are easy to tell apart: looked-up words and answers first, least recently played first. */
export function pickPairs(events: LogEvent[], questions: Question[], dictionary: Dictionary): Pair[] {
  const pool = new Map<string, Pair>(), add = (word: string, line: string | undefined, sentence: string) => {
    const meaning = shortMeaning(line ?? '');
    if (meaning && !pool.has(word)) pool.set(word, { word, meaning, sentence });
  };
  for (const [word, state] of wordStates(events)) if (!state.mastered) add(word, lookUp(dictionary, word)[0], state.sentence);
  for (const q of questions) { const card = answerWord(q); if (card) add(card.word, card.meanings[0], card.sentence); }
  for (const q of questions) for (const [word, pos, meaning] of q.options) if (/^[A-Za-z]{4,}$/.test(word) && /^(n|v|adj|adv)\b/.test(pos)) add(word.toLowerCase(), meaning, '');

  const last = new Map(plays(events, 'match').map((e) => [e.item, e.t])), chosen: Pair[] = [];
  for (const p of [...pool.values()].sort((a, b) => (last.get(a.word) ?? 0) - (last.get(b.word) ?? 0))) {
    if (chosen.length === PAIRS) break;
    if (!chosen.some((c) => c.word.slice(0, 4) === p.word.slice(0, 4) || c.meaning.includes(p.meaning) || p.meaning.includes(c.meaning))) chosen.push(p);
  }
  return chosen;
}

/** Two choices at first, then three and four, each after twenty questions answered well. */
export function choiceCount(events: LogEvent[]): number {
  let count = 2, recent: boolean[] = [];
  for (const e of plays(events, 'duel')) {
    if (e.choices !== count) continue;
    recent = [...recent, e.firstTry].slice(-RAISE_AFTER);
    if (count < 4 && recent.length === RAISE_AFTER && recent.filter(Boolean).length >= RAISE_AFTER * RAISE_AT) { count++; recent = []; }
  }
  return count;
}

/** Short unseen Part 5 questions of the kinds being learned, one kind after another. */
export function pickDuels(events: LogEvent[], tests: Test[]): Duel[] {
  const { seen, skills } = computeProgress(events), count = choiceCount(events);
  const learning = Object.entries(skills).filter(([skill, s]) => !s.mastered && skill.startsWith('grammar|')).map(([skill]) => skill);
  const fresh = [...tests].reverse().flatMap((t) => t.groups.filter((g) => g.part === 5).flatMap((g) => g.questions.map((question) => ({ id: `${t.id}-${question.n}`, question }))))
    .filter(({ id, question }) => !seen.has(id) && question.marks.some((m) => m.clue && question.text.includes(m.text)));
  const reserved = new Set(learning.filter((skill) => fresh.filter((c) => skillOf(c.question.kind, 5) === skill).length < RESERVE));
  const usable = fresh.filter((c) => !reserved.has(skillOf(c.question.kind, 5))), kinds = new Set(learning.map((s) => baseKind(skillName(s))));
  const byKind = Object.values(Object.groupBy(usable.filter((c) => !kinds.size || kinds.has(baseKind(c.question.kind))), (c) => baseKind(c.question.kind)));
  const queues = (byKind.length ? byKind : [usable.length ? usable : fresh]).map((list = []) => list.slice(0, POOL).sort((a, b) => countWords(a.question.text) - countWords(b.question.text)));
  const start = plays(events, 'duel').length % queues.length, picked: typeof usable = [];
  for (let i = 0; picked.length < DUELS && queues.some((q) => q.length); i++) picked.push(...queues[(start + i) % queues.length].splice(0, 1));
  return picked.map(({ id, question }) => {
    const pos = question.options[question.answer][1], wrong = question.options.map((_, i) => i).filter((i) => i !== question.answer);
    // The clearest contrast first: another part of speech.
    wrong.sort((a, b) => Number(question.options[a][1] === pos) - Number(question.options[b][1] === pos));
    return { id, question, options: [question.answer, ...wrong.slice(0, count - 1)].sort((a, b) => a - b) };
  });
}

export const roundsPlayed = (events: LogEvent[]) => events.filter((e) => e.type === 'round').length;
/** Every finished round uncovers one piece of a picture. */
export const pictureOf = (rounds: number) => (rounds && rounds % PIECES === 0 ? { picture: rounds / PIECES - 1, pieces: PIECES } : { picture: Math.floor(rounds / PIECES), pieces: rounds % PIECES });
export function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
