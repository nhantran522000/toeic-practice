// Browser-side settings, formatting and test loading.
import { extraTest } from './extra-questions.ts';
import { splitId } from './rules.ts';
import { allEvents } from './store.ts';
import { pickVoice } from './voice.ts';
import type { Dictionary } from './words.ts';
import type { AnswerEvent, Color, Group, ListenTest, Part, Question, Style, Test, TestEntry } from './types.ts';

export const PARTS: Part[] = [5, 6, 7];
export const PART_NAMES: Record<Part | 'all', string> = { 5: 'Part 5', 6: 'Part 6', 7: 'Part 7', all: 'Cả đề' };
export const COLOR_NAMES: Record<Color, string> = { y: 'Danh từ', b: 'Động từ', g: 'Tính từ', p: 'Trạng từ' };
export const LETTERS = 'ABCD';

export function device(): string {
  if (!localStorage.device) {
    const { userAgent } = navigator, name = /iPhone|iPad/.test(userAgent) ? 'iPhone' : /Mac/.test(userAgent) ? 'Mac' : 'other';
    localStorage.device = `${name}-${crypto.randomUUID().slice(0, 4)}`;
  }
  return localStorage.device;
}
export const settings = {
  get mode(): Style | 'exam' { return localStorage.mode ?? 'steps'; },
  saveMode(mode: Style | 'exam') { localStorage.mode = mode; },
  get list(): 'read' | 'listen' { return localStorage.list ?? 'read'; },
  set list(list: 'read' | 'listen') { localStorage.list = list; },
  get coloring() { return localStorage.coloring !== '0'; },
  set coloring(on: boolean) { localStorage.coloring = on ? '1' : '0'; },
};

export const shortDate = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;
export function clock(seconds: number) {
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, pad = (n: number) => String(n).padStart(2, '0');
  return `${h ? `${h}:${pad(m)}` : m}:${pad(s % 60)}`;
}
export const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
export const numberOf = (event: AnswerEvent) => splitId(event.question)[1];

const tests = new Map<string, Promise<Test>>([[extraTest.id, Promise.resolve(extraTest)]]);
export function loadTest(id: string): Promise<Test> {
  let test = tests.get(id);
  if (!test) {
    test = fetch(`/tests/${id}.json`).then((res) => {
      if (!res.ok) throw new Error(`test ${id}: ${res.status}`);
      return res.json();
    });
    test.catch(() => tests.delete(id)); // try again next time
    tests.set(id, test);
  }
  return test;
}
/** Listening is optional: a question bank without it has no listening section. */
export const loadListening = (): Promise<ListenTest[]> => fetch('/tests/listening.json').then((res) => (res.ok ? res.json() : []), () => []);
let words: Promise<Dictionary> | undefined;
/** The dictionary is optional: without one, every lookup simply finds nothing. */
export function loadWords(): Promise<Dictionary> {
  return (words ??= fetch('/tests/words.json').then((res) => (res.ok ? res.json() : {}), () => { words = undefined; return {}; }));
}
const voice = () => ('speechSynthesis' in window ? pickVoice(speechSynthesis.getVoices()) : undefined);
if (typeof window !== 'undefined') voice(); // the first call only starts loading the list
/** Also true while the list is still loading, so the buttons don't appear late. */
export const canSpeak = () => 'speechSynthesis' in window && (speechSynthesis.getVoices().length === 0 || voice() !== undefined);
export function speak(text: string) {
  const natural = voice();
  if (!natural) return;
  const speech = new SpeechSynthesisUtterance(text);
  speech.voice = natural;
  speech.lang = natural.lang;
  speech.rate = 0.9;
  speechSynthesis.cancel();
  speechSynthesis.speak(speech);
}
/**
 * Every test that can be loaded now, least suitable for extra practice first: tests in the format
 * used before 2016 (40 questions in Part 5), then the extra questions, then the current tests.
 */
export async function loadAllTests(index: TestEntry[]): Promise<Test[]> {
  const old = index.filter((t) => t.counts[5] === 40), current = index.filter((t) => t.counts[5] !== 40);
  const results = await Promise.allSettled([...old.map((t) => t.id), extraTest.id, ...current.map((t) => t.id)].map(loadTest));
  return results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}
export function findQuestion(test: Test, number: number): [Group, Question] {
  for (const group of test.groups) {
    const question = group.questions.find((q) => q.n === number);
    if (question) return [group, question];
  }
  throw new Error(`${test.id} has no question ${number}`);
}

/** Part 5 questions already answered: missed ones first, then the newest. */
export async function answeredQuestions(): Promise<Question[]> {
  const latest = new Map<string, AnswerEvent>();
  for (const e of allEvents()) if (e.type === 'answer' && e.part === 5 && e.t >= (latest.get(e.question)?.t ?? 0)) latest.set(e.question, e);
  const missed = new Set(allEvents().flatMap((e) => (e.type === 'answer' && !e.correct ? e.question : [])));
  const list = [...latest.values()].sort((a, b) => Number(missed.has(b.question)) - Number(missed.has(a.question)) || b.t - a.t);
  const questions = await Promise.all(list.map(async (e) => { const [test, n] = splitId(e.question); return loadTest(test).then((t) => findQuestion(t, n)[1], () => []); }));
  return questions.flat();
}

/** Counts seconds while the page is visible. */
export function createStopwatch() {
  let start = Date.now(), hiddenAt = 0, total = 0;
  const onVisibility = () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt) { start += Date.now() - hiddenAt; hiddenAt = 0; }
  };
  return {
    run() {
      start = Date.now();
      document.addEventListener('visibilitychange', onVisibility);
      return () => document.removeEventListener('visibilitychange', onVisibility);
    },
    /** Seconds since the last lap or reset, added to the total. */
    lap() {
      const seconds = Math.round((Date.now() - start) / 100) / 10;
      start = Date.now();
      total += seconds;
      return seconds;
    },
    reset() { start = Date.now(); },
    total: () => Math.round(total * 10) / 10,
  };
}
