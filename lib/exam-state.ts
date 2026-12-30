// The running test. Only one can be open at a time.
import { create } from 'zustand';
import { device } from './client.ts';
import { isListening, skillOf } from './parts.ts';
import { timeLimit } from './screens.ts';
import { gradeRun } from './score.ts';
import { record } from './store.ts';
import type { DraftEvent, Mode, PartId, Reply, Screen, Section } from './types.ts';

export interface Run { attempt: string; mode: Mode; section: Section; test: string; title: string; parts: PartId[]; screens: Screen[]; limit: number }
interface Progress { at: number; answers: Record<string, Reply>; times: Record<string, number>; flags: string[]; heard: string[] }
interface ExamState extends Progress {
  run: Run | null;
  /** The recording that is playing now; once left, it counts as heard. */
  playing: string | null;
}
const EMPTY: Progress = { at: 0, answers: {}, times: {}, flags: [], heard: [] };
export const useExam = create<ExamState>(() => ({ ...EMPTY, run: null, playing: null }));
const { getState: get, setState: set } = useExam;

export function startRun(run: Omit<Run, 'limit' | 'attempt'> & { attempt?: string }, draft?: DraftEvent) {
  const full: Run = { ...run, attempt: run.attempt ?? crypto.randomUUID(), limit: timeLimit(run.screens, run.section) };
  const saved = draft && { at: Math.min(draft.position, run.screens.length - 1), answers: draft.answers, times: draft.times, flags: draft.flags ?? [], heard: draft.heard ?? [] };
  set({ ...EMPTY, ...saved, run: full, playing: null });
}
const SAVE_DELAY = 500;
let timer: ReturnType<typeof setTimeout> | undefined;
const draftOf = (run: Run): DraftEvent => {
  const { at, answers, times, flags, heard } = get();
  return { id: `draft-${run.attempt}`, t: Date.now(), type: 'draft', device: device(), attempt: run.attempt, test: run.test, section: run.section, parts: run.parts, answers, times, flags, heard, position: at };
};
/** Practice rounds are short and are not kept when left early. */
export async function saveNow() {
  clearTimeout(timer);
  const { run } = get();
  if (run?.mode === 'exam') await record(draftOf(run));
}
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => void saveNow(), SAVE_DELAY);
}

export const screenAt = ({ run, at }: ExamState) => run!.screens[at];
export function go(at: number) {
  const { run, playing, heard } = get();
  if (!run || at < 0 || at >= run.screens.length) return;
  set({ at, playing: null, ...(playing && { heard: [...heard, playing] }) });
  save();
}
export function jumpTo(question: string) { go(get().run!.screens.findIndex((s) => s.questions.some((q) => q.id === question))); }
export function reply(question: string, value: Reply) { set({ answers: { ...get().answers, [question]: value } }); save(); }
export function toggleFlag(question: string) {
  const { flags } = get();
  set({ flags: flags.includes(question) ? flags.filter((f) => f !== question) : [...flags, question] });
  save();
}
export const markPlaying = (key: string) => set({ playing: key });
export function markHeard(key: string) { set({ playing: null, heard: [...new Set([...get().heard, key])] }); save(); }
export function addTime(seconds: number) {
  const state = get(), { key } = screenAt(state);
  set({ times: { ...state.times, [key]: (state.times[key] ?? 0) + seconds } });
}
export const spentOf = (times: Record<string, number>) => Object.values(times).reduce((a, b) => a + b, 0);

/** Set while someone is speaking: ends the recording and stores it, so that leaving or submitting never loses a reply. */
export const speech: { finish: (() => Promise<void>) | null } = { finish: null };

/** Pauses the test: it is saved and can be continued later. */
export async function leave() { await speech.finish?.(); await saveNow(); set({ run: null, playing: null }); }
/** Grades everything and returns the attempt to show. */
export async function submit(): Promise<string> {
  await speech.finish?.();
  const { run, answers, times } = get();
  if (!run) throw new Error('no test is open');
  clearTimeout(timer);
  await record(...gradeRun(run.screens, answers, times, { attempt: run.attempt, test: run.test, section: run.section, parts: run.parts, mode: run.mode, device: device(), t: Date.now(), seconds: spentOf(times) }));
  set({ run: null, playing: null });
  return run.attempt;
}

export const needsSound = (screens: Screen[]) => screens.some((s) => s.audio);
export const needsMicrophone = (screens: Screen[]) => screens.some((s) => skillOf(s.part) === 'SPEAKING');
export const playsOnce = (screen: Screen) => isListening(screen.part);
