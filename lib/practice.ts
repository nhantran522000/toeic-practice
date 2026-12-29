// Chooses fresh questions for the kinds the learner has missed, and shortens Part 7 passages
// to the lines around the evidence. Pure functions, no DOM.
import { cluesFor, findPhrase, kindOf, type Range } from './grading.ts';
import { baseKind, dayOf, skillOf } from './rules.ts';
import type { AnswerEvent, Group, LogEvent, Question, Test } from './types.ts';

const SHORT = 130; // words; shorter excerpts are preferred
const HEADER = /^(To|From|Subject|Re|Dear)\b/;
const DOCUMENT_RULE = '\n\n----------------------\n\n', GAP = '\n\n[…]\n\n';
export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Ranges of the separate documents in a passage, which are divided by ruled lines. */
function documents(text: string): Range[] {
  const docs: Range[] = [];
  let from = 0;
  for (const m of text.matchAll(/^[-_=*]{5,}[ \t]*$/gm)) { docs.push([from, m.index]); from = m.index + m[0].length; }
  return [...docs, [from, text.length] as Range].filter(([a, b]) => text.slice(a, b).trim());
}
/** The whole table around a position, or null when the position is not inside a table. */
function tableAround(text: string, at: number): Range | null {
  const isRow = (start: number) => /^\s*\|/.test(text.slice(start, text.indexOf('\n', start) < 0 ? undefined : text.indexOf('\n', start)));
  let start = text.lastIndexOf('\n', at - 1) + 1;
  if (!isRow(start)) return null;
  while (start > 0) { const previous = text.lastIndexOf('\n', start - 2) + 1; if (!isRow(previous)) break; start = previous; }
  let end = at;
  for (;;) { const stop = text.indexOf('\n', end); if (stop < 0) return [start, text.length]; if (!isRow(stop + 1)) return [start, stop]; end = stop + 1; }
}

/**
 * The part of a Part 7 passage needed for one question: every piece of evidence with a sentence on
 * either side, the opening and address lines of its document, and the people the question names. Returns null when no reliable excerpt can be made.
 */
export function excerpt(group: Group, question: Question): Group | null {
  if (group.part !== 7) return group;
  const { text, units, clues } = cluesFor(group, question), docs = documents(text), { kind } = question;
  const anchors: Range[] = clues.map((c) => [units[c.places[0][0]][0], units[c.places[0].at(-1)!][1]]);
  for (const m of question.text.matchAll(/["“]([^"”]+)["”]|(?<!\w)['‘]([^'’]+)['’](?!\w)/g)) { // the word or line being asked about
    const found = findPhrase(text, (m[1] ?? m[2]).trim());
    if (kindOf(kind, 7) === 'Từ đồng nghĩa' && found.length !== 1) return null;
    if (found.length) anchors.push(found[0]);
  }
  if (/^Điền câu/.test(kind)) for (const n of [1, 2, 3, 4]) { const at = text.indexOf(`[${n}]`); if (at < 0) return null; anchors.push([at, at + 3]); }
  if (!anchors.length) return null;

  const docOf = (at: number) => docs.findIndex(([a, b]) => at >= a && at < b), used = new Set(anchors.map(([a]) => docOf(a)));
  if (/^Kết hợp \d bài/.test(kind) && used.size < 2) return null;
  const ranges: Range[] = [];
  for (const [start, end] of anchors) {
    const doc = docs[docOf(start)], inside = units.filter(([a, b]) => a >= doc[0] && b <= doc[1]);
    if (/NOT/.test(kind)) { ranges.push([inside[0][0], inside.at(-1)![1]]); continue; } // the other options must be checked too
    const first = inside.findIndex(([, b]) => b > start), last = inside.findLastIndex(([a]) => a < end);
    if (first < 0 || last < first) return null;
    ranges.push(inside[0], ...inside.filter(([a, b]) => HEADER.test(text.slice(a, b))));
    for (const i of [first - 1, last + 1]) if (inside[i] && !tableAround(text, inside[i][0])) ranges.push(inside[i]);
    for (const unit of inside.slice(first, last + 1)) ranges.push(tableAround(text, unit[0]) ?? unit);
    if (/^Mục đích/.test(kind)) ranges.push(...inside.slice(0, 3));
  }
  for (const [, name] of question.text.matchAll(/\b(?:Mr|Ms|Mrs|Dr)\. ([\p{L}'-]+?)(?:'s)?\b/gu)) {
    const mention = findPhrase(text, name)[0], unit = mention && units.find(([a, b]) => mention[0] >= a && mention[0] < b);
    if (unit) ranges.push(unit);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const pieces: Range[] = [];
  for (const range of ranges) {
    const last = pieces.at(-1);
    if (last && (range[0] <= last[1] || !/[\p{L}\p{N}]/u.test(text.slice(last[1], range[0]))) && docOf(last[0]) === docOf(range[0])) last[1] = Math.max(last[1], range[1]);
    else pieces.push([...range]);
  }
  const passage = pieces.map(([a, b], i) => (i ? (docOf(a) === docOf(pieces[i - 1][0]) ? GAP : DOCUMENT_RULE) : '') + text.slice(a, b)).join('');
  return { ...group, passage };
}

export interface Pick { id: string; skill: string }

/**
 * Up to `count` questions for a skill: unseen ones of exactly that kind first, then unseen ones of
 * the wider kind, then seen ones. Tests are searched from last to first, so the next tests stay fresh.
 */
export function pickSimilar(skill: string, tests: Test[], seen: Set<string>, count: number): Pick[] {
  const picks: Pick[] = [], groups = new Set<Group>();
  const all = [...tests].reverse().flatMap((t) => t.groups.flatMap((group) => group.questions.map((question) => ({ id: `${t.id}-${question.n}`, group, question, skill: skillOf(question.kind, group.part) }))));
  const exact = all.filter((c) => c.skill === skill), wider = all.filter((c) => c.skill !== skill && baseKind(c.skill) === baseKind(skill));
  for (const [list, wasSeen] of [[exact, false], [wider, false], [exact, true], [wider, true]] as const) {
    const candidates = list.filter((c) => seen.has(c.id) === wasSeen).flatMap((c) => {
      const short = excerpt(c.group, c.question);
      if (!short) return wasSeen ? [{ ...c, cost: Infinity }] : [];
      const words = countWords(short.passage);
      return [{ ...c, cost: c.group.part === 7 ? Math.max(0, words - SHORT) : words }];
    }).sort((a, b) => (a.cost === b.cost ? 0 : a.cost - b.cost));
    for (const c of candidates) {
      if (picks.length === count) return picks;
      if (groups.has(c.group)) continue;
      groups.add(c.group);
      picks.push({ id: c.id, skill });
    }
  }
  return picks;
}

const FIRST_LENGTH = 90, LONGER = 10, LONGEST = 250, GOOD_DAY = 0.7;
/** Words to aim for in the daily evidence search. It grows by a little after every good day. */
export function readingLength(events: LogEvent[]) {
  const days = Object.values(Object.groupBy(events.filter((e): e is AnswerEvent => e.type === 'answer' && e.mode === 'find'), (e) => dayOf(e.t)));
  const good = days.filter((list = []) => list.length > 1 && list.filter((e) => e.correct).length >= list.length * GOOD_DAY).length;
  return Math.min(LONGEST, FIRST_LENGTH + LONGER * good);
}
/** An unseen single-document passage of about `length` words, with the questions whose evidence can be tapped. */
export function pickReading(tests: Test[], seen: Set<string>, length: number): { test: string; group: Group; questions: Question[] } | null {
  let best: ReturnType<typeof pickReading> = null, distance = Infinity;
  for (const test of [...tests].reverse()) {
    for (const group of test.groups) {
      if (group.part !== 7 || documents(group.passage).length > 1 || group.questions.some((q) => seen.has(`${test.id}-${q.n}`))) continue;
      const questions = group.questions.filter((q) => !/NOT|^Từ đồng nghĩa|^Điền câu/.test(q.kind) && cluesFor(group, q).clues.length);
      const off = Math.abs(countWords(group.passage) - length);
      if (questions.length >= 2 && off < distance) { best = { test: test.id, group, questions }; distance = off; }
    }
  }
  return best;
}
