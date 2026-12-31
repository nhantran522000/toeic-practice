// Where the marks of a solution fall in the question and its passage. Pure functions.
import type { Mark, Question } from './types.ts';

export type Range = [start: number, end: number];
export interface PlacedMark { mark: Mark; range: Range }

/** The place of some words: whole words first, then the ones nearest to the blank. */
function find(text: string, words: string, blank: string): Range | null {
  const places: Range[] = [], letter = /[\p{L}\p{N}]/u;
  for (let i = text.indexOf(words); i >= 0; i = text.indexOf(words, i + 1)) places.push([i, i + words.length]);
  const cutsWord = ([a, b]: Range) => (letter.test(text[a]) && letter.test(text[a - 1] ?? '')) || (letter.test(text[b - 1]) && letter.test(text[b] ?? ''));
  const whole = places.filter((p) => !cutsWord(p)), gap = text.indexOf(blank);
  const distance = ([a, b]: Range) => (gap < 0 ? 0 : Math.max(a - gap - blank.length, gap - b, 0));
  return (whole.length ? whole : places).reduce<Range | null>((best, p) => (best && distance(best) <= distance(p) ? best : p), null);
}

/** Words found in both the question and the passage are marked in the question; listed twice, in both. */
export function placeMarks({ n, text, marks }: Pick<Question, 'n' | 'text' | 'marks'>, passage: string) {
  const question: PlacedMark[] = [], inPassage: PlacedMark[] = [];
  for (const mark of marks) {
    const range = question.some((m) => m.mark.text === mark.text) ? null : find(text, mark.text, '_____');
    if (range) { question.push({ mark, range }); continue; }
    const place = find(passage, mark.text, `[[${n}]]`);
    if (place) inPassage.push({ mark, range: place });
  }
  return { question, passage: inPassage };
}

/** Part of a text, cut wherever a mark starts or ends. */
export function pieces(text: string, [start, end]: Range, marks: PlacedMark[]) {
  const cuts = [...new Set([start, end, ...marks.flatMap((m) => m.range).filter((i) => i > start && i < end)])].sort((a, b) => a - b);
  return cuts.slice(1).map((to, i) => ({ text: text.slice(cuts[i], to), marks: marks.filter(({ range: [a, b] }) => a < to && b > cuts[i]).map((m) => m.mark) }));
}
