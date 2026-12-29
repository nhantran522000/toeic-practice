export type Part = 5 | 6 | 7;
export type Color = 'y' | 'b' | 'g' | 'p';
export type Option = [word: string, partOfSpeech: string, meaning: string];

export interface Mark { text: string; color: Color | ''; clue: boolean; strike: boolean; note: string }
export interface Question {
  n: number; text: string; options: Option[]; answer: number;
  kind: string; steps: string[]; explanation: string; marks: Mark[];
}
export interface Group { part: Part; passage: string; questions: Question[] }
export interface Test { id: string; title: string; groups: Group[] }
export interface TestEntry { id: string; title: string; counts: Record<Part, number> }

export interface StepLog {
  kind?: { chosen: string; expected: string; correct: boolean; seconds: number };
  color?: { missed: [string, Color][]; wrong: [string, Color, Color][]; correct: boolean; seconds: number };
  clue?: { missed: string[]; extra: string[]; correct: boolean; seconds: number };
  eliminate: { list: number[]; wrong: boolean };
  meaning: boolean;
  choose?: { seconds: number };
}

interface BaseEvent { id: string; t: number; device: string; attempt: string }
/** Modes answered one question at a time; a test without a style is a mock exam. */
export type Style = 'steps' | 'easy';
/** `easy`: hints on request, so it never counts as a score. `similar`: a fresh question of a missed kind. `find`: evidence search only. `review`: the same question again, no longer used. */
export type Mode = 'exam' | 'steps' | 'easy' | 'similar' | 'find' | 'retry' | 'review';
/** How much the guide of the easiest mode explains: 0 everything, 2 only what to ask yourself. */
export type GuideLevel = 0 | 1 | 2;
export interface AnswerEvent extends BaseEvent {
  type: 'answer'; mode: Mode; question: string; part: Part; kind: string;
  choice: number | null; correct: boolean; seconds: number; steps?: StepLog;
  hints?: number; // easiest mode: how far the guide was followed, see `Revealed` in easy.ts
  level?: GuideLevel; // easiest mode: how detailed the guide was, when it was used
  skill?: string; // the missed kind being practised
  fullPassage?: boolean; // the learner opened the whole passage instead of the excerpt
}
export interface SubmitEvent extends BaseEvent {
  type: 'submit'; test: string; part: Part | 'all'; correct: number; total: number; seconds: number; style?: Style;
}
export interface DraftEvent extends BaseEvent {
  type: 'draft'; test: string; part: Part | 'all'; answers: Record<string, number | null>;
  times: Record<string, number>; position: number; style?: Style; discarded?: boolean;
}
/** A word looked up while working. */
export interface LookupEvent extends BaseEvent { type: 'lookup'; word: string; sentence: string; found: boolean }
/** A vocabulary card in the warm-up. */
export interface WordEvent extends BaseEvent { type: 'word'; word: string; sentence: string; known: boolean }
/** One word or question played in a game. `item` is the word, or the question's id. */
export interface PlayEvent extends BaseEvent { type: 'play'; game: 'match' | 'duel'; item: string; firstTry: boolean; seconds: number; choices?: number }
/** A finished round of a game. */
export interface RoundEvent extends BaseEvent { type: 'round'; game: PlayEvent['game'] }
export type LogEvent = AnswerEvent | SubmitEvent | DraftEvent | LookupEvent | WordEvent | PlayEvent | RoundEvent;
export interface EventPage { server: string; events: LogEvent[]; cursor: number; more: boolean }
export interface AppendResult { server: string; saved: number; rejected: (string | null)[] }
