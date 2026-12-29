// The easiest mode shows every hint at once, except the answer. Pure functions, no DOM.
import type { Question } from './types.ts';

export interface EasyHints { kind: string; dropped: number[]; notes: { text: string; note: string }[]; steps: string[] }

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const phrase = (text: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(text)}(?![\\p{L}\\p{N}])`, 'giu');
/** Options named by letter, as in "loại A và B". Times such as 9 A.M. are not options. */
const lettersIn = (text: string) => [...text.matchAll(/(?<![\p{L}\p{N}.])[A-D](?![\p{L}\p{N}]|\.M)/gu)].map((m) => 'ABCD'.indexOf(m[0]));

/**
 * Two wrong options are crossed out, those rejected by the hints first, then other parts of speech.
 * The answer is blanked out of the hints, and hints that decide between the two options left are removed.
 */
export function easyHints({ kind, options, answer, steps, marks }: Question): EasyHints {
  const word = phrase(options[answer][0]), blank = (text: string) => text.replace(word, '___');
  const notes = marks.filter((m) => m.clue && m.note).map(({ text, note }) => ({ text, note }));
  const rejected = [...steps, ...notes.map((n) => n.note)].map(lettersIn).filter((list) => !list.includes(answer)).flat();
  const rank = (i: number) => (rejected.includes(i) ? 0 : options[i][1] !== options[answer][1] ? 1 : 2);
  const wrong = options.map((_, i) => i).filter((i) => i !== answer).sort((a, b) => rank(a) - rank(b)), dropped = wrong.slice(0, 2);
  const others = wrong.slice(2).map((i) => phrase(options[i][0]));
  const allowed = (text: string) => lettersIn(text).every((i) => dropped.includes(i)) && !others.some((re) => text.search(re) >= 0);
  // The first step only compares all the options, so naming one of them gives nothing away.
  const compares = (step: string, i: number) => i === 0 && /^Nhìn đáp án/.test(step) && !lettersIn(step).length;
  return {
    kind: blank(kind), dropped: dropped.sort((a, b) => a - b),
    notes: notes.filter((n) => allowed(n.note)).map((n) => ({ ...n, note: blank(n.note) })),
    steps: steps.flatMap((step, i) => (compares(step, i) ? step : allowed(step) ? blank(step) : [])),
  };
}
