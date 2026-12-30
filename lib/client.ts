// Browser-side helpers: this device, formatting, and loading the question bank.
import { dayOf } from './progress.ts';
import { buildScreens, splitId, type Sources } from './screens.ts';
import type { ListenTest, PartId, Screen, SwTest, Test, TestEntry } from './types.ts';

export const LETTERS = 'ABCD';
export function device(): string {
  if (!localStorage.device) {
    const { userAgent } = navigator, name = /iPhone|iPad/.test(userAgent) ? 'iPhone' : /Mac/.test(userAgent) ? 'Mac' : 'other';
    localStorage.device = `${name}-${crypto.randomUUID().slice(0, 4)}`;
  }
  return localStorage.device;
}
export function clock(seconds: number) {
  const s = Math.abs(Math.round(seconds)), h = Math.floor(s / 3600), pad = (n: number) => String(n).padStart(2, '0');
  return `${seconds <= -1 ? '-' : ''}${h ? `${h}:` : ''}${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
export const shortDate = (time: number) => { const [, month, day] = dayOf(time).split('-'); return `${day}/${month}`; };

/** The lists of every test. Listening, and Speaking and Writing, are optional parts of a question bank. */
export interface Bank { index: TestEntry[]; listening: ListenTest[]; sw: SwTest[] }
async function json<T>(name: string, missing?: T): Promise<T> {
  const res = await fetch(`/tests/${name}.json`);
  if (res.status === 404 && missing !== undefined) return missing;
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
}
export const loadBank = async (): Promise<Bank> => {
  const [index, listening, sw] = await Promise.all([json<TestEntry[]>('index'), json<ListenTest[]>('listening', []), json<SwTest[]>('sw', [])]);
  return { index, listening, sw };
};
/** Files to keep for use without a connection. */
export const bankFiles = (bank: Bank) => ['index', 'listening', 'sw', ...bank.index.map((t) => t.id)];

const tests = new Map<string, Promise<Test>>();
function loadReading(id: string) {
  const test = tests.get(id) ?? json<Test>(id);
  test.catch(() => tests.delete(id)); // try again next time
  tests.set(id, test);
  return test;
}
export async function loadSources(bank: Bank, id: string): Promise<Sources> {
  const has = <T extends { id: string }>(list: T[]) => list.find((t) => t.id === id);
  return { listening: has(bank.listening), sw: has(bank.sw), ...(has(bank.index) && { reading: await loadReading(id) }) };
}
export const loadScreens = async (bank: Bank, id: string, parts: PartId[]): Promise<Screen[]> => buildScreens(await loadSources(bank, id), parts);
export const titleOf = (bank: Bank, id: string) => [...bank.index, ...bank.listening, ...bank.sw].find((t) => t.id === id)?.title ?? id;

/** The sources of every test the questions come from, by test. Questions of removed tests are left out. */
export async function sourcesOf(bank: Bank, questions: string[]): Promise<Map<string, Sources>> {
  const ids = [...new Set(questions.map((q) => splitId(q)[0]))];
  return new Map(await Promise.all(ids.map(async (id): Promise<[string, Sources]> => [id, await loadSources(bank, id)])));
}
