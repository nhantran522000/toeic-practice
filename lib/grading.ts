// Grading for step-by-step mode. Pure functions, no DOM.
import type { AnswerEvent, Color, Group, Part, Question } from './types.ts';

export type Range = [start: number, end: number];
export interface Clue { text: string; places: number[][] }
export interface ClueSearch { text: string; units: Range[]; clues: Clue[] }

const GRAMMAR_KINDS = ['Từ loại', 'Dạng động từ', 'Từ vựng', 'Giới từ, liên từ', 'Đại từ, từ hạn định'];
const READING_KINDS = ['Chi tiết', 'Suy luận', 'Mục đích, chủ đề', 'Kết hợp nhiều bài', 'Từ đồng nghĩa', 'Hàm ý câu nói', 'Điền câu vào vị trí'];
const SENTENCE_KIND = 'Điền câu';
export const VOCABULARY = GRAMMAR_KINDS[2];

// First match wins. Patterns match the free-text `kind` stored with each question.
const READING_PATTERNS: [RegExp, string][] = [
  [/^(Mục đích|Chủ đề|Ý chính)/, READING_KINDS[2]],
  [/^Kết hợp/, READING_KINDS[3]],
  [/^Điền câu/, READING_KINDS[6]],
  [/^Hàm ý/, READING_KINDS[5]],
  [/^Từ đồng nghĩa/, READING_KINDS[4]],
  [/^Suy luận/, READING_KINDS[1]],
];
const GRAMMAR_PATTERNS: [RegExp, string][] = [
  [/^Điền câu/, SENTENCE_KIND],
  [/^(Từ vựng|Trạng từ)/, VOCABULARY],
  [/^(Dạng động từ|Thì)/, GRAMMAR_KINDS[1]],
  [/^(Giới|Liên|Từ nối|Đảo)/, GRAMMAR_KINDS[3]],
  [/^(Đại từ|Từ hạn|Từ để hỏi|Từ hỏi|Mệnh đề)/, GRAMMAR_KINDS[4]],
];

export const kindsFor = (part: Part) => (part === 5 ? GRAMMAR_KINDS : part === 6 ? [...GRAMMAR_KINDS, SENTENCE_KIND] : READING_KINDS);
export function kindOf(kind: string, part: Part): string {
  const [patterns, fallback]: [[RegExp, string][], string] = part === 7 ? [READING_PATTERNS, READING_KINDS[0]] : [GRAMMAR_PATTERNS, GRAMMAR_KINDS[0]];
  return patterns.find(([re]) => re.test(kind))?.[1] ?? fallback;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
const isWordChar = (c: string | undefined) => WORD_CHAR.test(c || ' ');
const overlaps = (a: Range, b: Range) => a[0] < b[1] && b[0] < a[1];

/** Every range where `phrase` occurs in `text`, preferring whole-word matches. */
export function findPhrase(text: string, phrase: string): Range[] {
  const all: Range[] = [];
  for (let i = text.indexOf(phrase); phrase && i >= 0; i = text.indexOf(phrase, i + 1)) all.push([i, i + phrase.length]);
  const whole = all.filter(([a, b]) => !(isWordChar(text[a - 1]) && isWordChar(text[a])) && !(isWordChar(text[b]) && isWordChar(text[b - 1])));
  return whole.length ? whole : all;
}

const ABBREVIATION = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|St|No|Inc|Co|Ltd|Jr|Sr|Ave|a\.m|p\.m|[A-Z])\.$/;

/** Split text into tappable ranges: words, or sentences (table cells count as sentences). */
export function splitUnits(text: string, by: 'word' | 'sentence'): Range[] {
  const units: Range[] = [];
  const add = (start: number, raw: string) => {
    const s = raw.trim(), from = start + raw.length - raw.trimStart().length;
    if (WORD_CHAR.test(s) && !(by === 'word' && /\[\[|_{3,}/.test(s))) units.push([from, from + s.length]);
  };
  if (by === 'word') {
    for (const m of text.matchAll(/[^\s|]+/g)) add(m.index, m[0]);
    return units;
  }
  let offset = 0;
  for (const line of text.split('\n')) {
    if (line.includes('|')) {
      let at = offset;
      for (const cell of line.split('|')) {
        add(at, cell);
        at += cell.length + 1;
      }
    } else {
      let from = 0;
      for (const m of line.matchAll(/[.!?]+["'”’)\]]*(?=\s|$)/g)) {
        const end = m.index + m[0].length;
        if (ABBREVIATION.test(line.slice(from, end)) && line.slice(end).trim()) continue;
        add(offset + from, line.slice(from, end));
        from = end;
      }
      add(offset + from, line.slice(from));
    }
    offset += line.length + 1;
  }
  return units;
}

/**
 * The text to search, its tappable units, and the clues to find.
 * Each clue lists the unit indexes of every place it occurs; any of them is accepted.
 */
export function cluesFor(group: Group, question: Question): ClueSearch {
  const text = group.part === 5 ? question.text : group.passage;
  const units = splitUnits(text, group.part === 7 ? 'sentence' : 'word');
  const clues = question.marks
    .filter((m) => m.clue && (group.part === 5 || !question.text.includes(m.text)))
    .map((m) => ({
      text: m.text,
      places: findPhrase(text, m.text).map((range) => units.flatMap((u, i) => (overlaps(u, range) ? [i] : []))).filter((p) => p.length),
    }))
    .filter((clue) => clue.places.length);
  return { text, units, clues };
}

export function gradeClues({ text, units, clues }: ClueSearch, tapped: Iterable<number>, part: Part) {
  const picked = new Set(tapped), valid = new Set(clues.flatMap((c) => c.places.flat()));
  const missed = clues.filter((c) => !c.places.some((p) => p.some((i) => picked.has(i)))).map((c) => c.text);
  const extra = [...picked].filter((i) => !valid.has(i)).map((i) => text.slice(...units[i]));
  return { missed, extra, correct: !missed.length && extra.length <= (part === 7 ? 1 : 2) };
}

/** Expected colour of each word in a Part 5 sentence: Map of unit index to y | b | g | p. */
export function expectedColors(question: Question) {
  const units = splitUnits(question.text, 'word'), colors = new Map<number, Color>();
  for (const m of question.marks) {
    const { color } = m, range = findPhrase(question.text, m.text)[0];
    if (color && range) units.forEach((u, i) => { if (overlaps(u, range)) colors.set(i, color); });
  }
  return colors;
}

export function gradeColors(question: Question, painted: Map<number, Color>) {
  const units = splitUnits(question.text, 'word'), expected = expectedColors(question);
  const missed: [string, Color][] = [], wrong: [string, Color, Color][] = [];
  for (const [i, color] of expected) {
    const word = question.text.slice(...units[i]);
    const used = painted.get(i);
    if (!used) missed.push([word, color]);
    else if (used !== color) wrong.push([word, used, color]);
  }
  return { missed, wrong, correct: !wrong.length && missed.length <= Math.floor(expected.size / 4) };
}

/** Why a step-by-step answer was wrong, inferred from the recorded steps. */
export function causeOfMiss(answer: Pick<AnswerEvent, 'correct' | 'steps'>): string | null {
  if (answer.correct || !answer.steps) return null;
  const { clue, kind, meaning } = answer.steps;
  if (clue && !clue.correct) return 'chưa thấy dấu hiệu';
  if (kind && !kind.correct) return 'nhận sai dạng câu';
  return meaning ? 'thấy dấu hiệu, đã xem nghĩa mà vẫn chọn sai' : 'thấy dấu hiệu nhưng chọn sai (công thức hoặc nghĩa từ)';
}
