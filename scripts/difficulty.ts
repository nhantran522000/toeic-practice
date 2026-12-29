// node scripts/difficulty.ts [--write]   Rate every question in the question bank: 1 easy, 2 medium, 3 hard.
// A rating comes from the kind of question, how rare its words are across the bank, and how much has to be
// read and combined. Without --write it only prints a summary.
import fs from 'node:fs';
import path from 'node:path';
import { testsDir } from '../lib/test-bank.ts';
import type { Difficulty, Group, Question, Test, TestEntry } from '../lib/types.ts';

const LEVEL_2 = 1.7, LEVEL_3 = 2.6; // scores from which a question is medium, and hard
const words = (text: string) => text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
/** Groups the forms of a word: "decisive" and "decisively" count as one. */
const stem = (word: string) => word.replace(/(?:ations?|ments?|ness|ingly|edly|ively|ally|ing|ies|ied|ed|es|ly|s|e|y)$/, '') || word;
/** Whether two words are easy to mix up, like "founded" and "funded": same start, nearly the same letters. */
const alike = (a: string, b: string) => a !== b && a[0] === b[0] && stem(a) !== stem(b) && [...new Set(a)].filter((c) => b.includes(c)).length >= 0.8 * new Set(a + b).size;
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / (list.length || 1);

/** For each word, the share of tests that never use it. */
function rarityIn(tests: Test[]) {
  const seenIn = new Map<string, number>();
  for (const t of tests) {
    const text = t.groups.flatMap((g) => [g.passage, ...g.questions.flatMap((q) => [q.text, ...q.options.map((o) => o[0])])]).join(' ');
    for (const s of new Set(words(text).map(stem))) seenIn.set(s, (seenIn.get(s) ?? 0) + 1);
  }
  return (word: string) => 1 - (seenIn.get(stem(word)) ?? 0) / tests.length;
}
type Rarity = ReturnType<typeof rarityIn>;

const GRAMMAR: [RegExp, number][] = [
  [/^Điền câu/, 3.2], [/^(?:Đảo ngữ|Mệnh đề danh từ|Cấu trúc)/, 3],
  [/^Từ nối/, 2.4], [/^Từ vựng/, 1.95], [/^Đại từ quan hệ/, 2.2], [/^(?:Liên từ|Giới từ \/|Từ hạn định)/, 1.9],
  [/^Giới từ/, 2], [/^(?:Dạng động từ|Thì)/, 1.55], [/^So sánh/, 1.6], [/^Đại từ/, 1.4], [/^(?:Từ loại|Dạng từ)/, 1.3],
];
/** Details that make a grammar question harder or easier than others of its kind. */
const DETAILS: [RegExp, number][] = [
  [/rút gọn|giả định|phân từ|tương lai hoàn thành|bất định|whose|đảo/, 1], [/hoàn thành|danh từ ghép|linking|find \+ O|so sánh/, 0.4],
  [/cụm động từ|cố định/, 0.7], [/collocation|danh từ \+|động từ \+ (?!tân ngữ)/, 0.25], [/either|both|neither|cặp/, -0.6],
];
function rateGrammar(q: Question, passage: string, rarity: Rarity) {
  const vocabulary = /^Từ vựng/.test(q.kind), sentences = /^Điền câu/.test(q.kind), length = words(q.text).length;
  let score = (GRAMMAR.find(([kind]) => kind.test(q.kind))?.[1] ?? 2) + DETAILS.reduce((sum, [detail, extra]) => sum + (detail.test(q.kind) ? extra : 0), 0);
  if (!sentences) {
    const known = q.options.map((o) => average(words(o[0]).map(rarity)));
    score += vocabulary ? 1.6 * (known[q.answer] - 0.4) + 1.1 * (average(known) - 0.45) : 0.6 * (average(known) - 0.45);
    if (vocabulary && q.options.some((o) => alike(o[0], q.options[q.answer][0]))) score += 0.8;
    // A word whose ending points to another part of speech: "timely" is an adjective, "attendant" a noun.
    if (/^Từ loại/.test(q.kind) && (/^adj/.test(q.options[q.answer][1]) ? /ly$/ : /^n/.test(q.options[q.answer][1]) ? /(?:ant|al|ive|ing)$/ : /$^/).test(q.options[q.answer][0])) score += 1.2;
    const nouns = q.options.filter((o) => /^n\b/.test(o[1])).length;
    if (/^Từ loại/.test(q.kind) && /^n\b/.test(q.options[q.answer][1]) && nouns > 1) score += 0.7;
  }
  if (length > 22) score += 0.25;
  if (passage && vocabulary) score += 0.15; // the sentence alone is often not enough
  return score;
}

const READING: [RegExp, number][] = [
  [/^Kết hợp|^Tính toán/, 3.1], [/^Điền câu/, 3], [/^Hàm ý/, 2.6], [/^Suy luận/, 2.4], [/^Từ đồng nghĩa/, 2.1], [/^Chi tiết/, 1.95], [/^Tra bảng/, 1.6], [/^(?:Mục đích|Chủ đề|Ý chính)/, 1.45],
];
function rateReading(q: Question, passage: string) {
  const evidence = new Set(q.marks.filter((m) => m.clue && !q.text.includes(m.text)).flatMap((m) => words(m.text).map(stem)));
  const answer = words(q.options[q.answer][0]).filter((w) => w.length > 3).map(stem), repeated = answer.length ? answer.filter((w) => evidence.has(w)).length / answer.length : 0;
  let score = READING.find(([kind]) => kind.test(q.kind))?.[1] ?? 2;
  score += Math.min(0.7, Math.max(-0.3, (words(passage).length - 170) / 400));
  if (/NOT|EXCEPT/.test(q.text)) score += 0.8;
  if (/\b(?:indicated|stated|true|suggested|implied|mentioned)\b/.test(q.text)) score += 0.3; // nothing to scan for
  if (average(q.options.map((o) => words(o[0]).length)) > 6) score += 0.2;
  if (/^(?:Chi tiết|Tra bảng|Suy luận)/.test(q.kind)) score -= 0.8 * repeated; // the answer repeats the passage
  return score;
}

const levelOf = (score: number): Difficulty => (score >= LEVEL_3 ? 3 : score >= LEVEL_2 ? 2 : 1);
export function rateAll(tests: Test[]) {
  const rarity = rarityIn(tests), score = (g: Group, q: Question) => (g.part === 7 ? rateReading(q, g.passage) : rateGrammar(q, g.passage, rarity));
  return (g: Group, q: Question) => levelOf(score(g, q));
}

if (import.meta.main) {
  const dir = testsDir(path.join(import.meta.dirname, '..')), read = (id: string) => JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8'));
  const tests: Test[] = (read('index') as TestEntry[]).map((t) => read(t.id)), rate = rateAll(tests), counts: Record<string, number[]> = {};
  for (const t of tests) {
    for (const g of t.groups) for (const q of g.questions) { q.difficulty = rate(g, q); (counts[`Part ${g.part}`] ??= [0, 0, 0])[q.difficulty - 1]++; }
    if (process.argv.includes('--write')) fs.writeFileSync(path.join(dir, `${t.id}.json`), JSON.stringify(t));
  }
  for (const [part, [easy, medium, hard]] of Object.entries(counts)) console.log(`${part}: ${easy} easy, ${medium} medium, ${hard} hard`);
}
