export type Part = 5 | 6 | 7;
export type Color = 'y' | 'b' | 'g' | 'p';
export type Difficulty = 1 | 2 | 3;
export type Option = [word: string, partOfSpeech: string, meaning: string];

export interface Mark { text: string; color: Color | ''; clue: boolean; strike: boolean; note: string }
export interface Question {
  n: number; text: string; options: Option[]; answer: number;
  kind: string; steps: string[]; explanation: string; marks: Mark[];
  difficulty?: Difficulty; // missing when the question bank has not been rated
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
export interface AnswerEvent extends BaseEvent {
  type: 'answer'; mode: Mode; question: string; part: Part; kind: string;
  choice: number | null; correct: boolean; seconds: number; steps?: StepLog;
  hints?: number; // easiest mode: 0 no guide, 1 the clue was shown, 2 the wrong options were crossed out
  skill?: string; // the missed kind being practised
  fullPassage?: boolean; // the learner opened the whole passage instead of the excerpt
}
export interface SubmitEvent extends BaseEvent {
  type: 'submit'; test: string; part: Part | 'all'; correct: number; total: number; seconds: number; style?: Style;
}
export interface DraftEvent extends BaseEvent {
  type: 'draft'; test: string; part: Part | 'all'; answers: Record<string, number | null>;
  times: Record<string, number>; position: number; flags?: number[]; style?: Style; discarded?: boolean;
}
/** A word looked up while working. */
export interface LookupEvent extends BaseEvent { type: 'lookup'; word: string; sentence: string; found: boolean }
/** A vocabulary card in the warm-up. */
export interface WordEvent extends BaseEvent { type: 'word'; word: string; sentence: string; known: boolean }
/** One word or question played in a game. `item` is the word, or the question's id. */
export interface PlayEvent extends BaseEvent { type: 'play'; game: 'match' | 'duel'; item: string; firstTry: boolean; seconds: number; choices?: number }
/** A finished round of a game. */
export interface RoundEvent extends BaseEvent { type: 'round'; game: PlayEvent['game'] }
export type ListenPart = 1 | 2 | 3 | 4;
/** `lines` are what the recording says for each option; Part 2 also has the spoken `question`. */
export interface ListenQuestion { n: number; part: 1 | 2; answer: number; audio: string; image?: string; question?: string; lines: string[] }
/** `line`: index of the sentence that gives the answer, when it is known. */
export interface TalkQuestion { n: number; text: string; options: string[]; answer: number; line?: number }
/** A conversation or talk of Parts 3 and 4. `lines` are its sentences as [start, end, text], in seconds. */
export interface Talk { part: 3 | 4; audio: string; image?: string; lines: [number, number, string][]; questions: TalkQuestion[] }
export interface ListenTest { id: string; title: string; questions: ListenQuestion[]; talks: Talk[] }
/** `read`: the text was shown before answering. `again`: heard before, so it does not count. */
export interface ListenEvent extends BaseEvent {
  type: 'listen'; question: string; part: ListenPart; choice: number; correct: boolean; seconds: number; plays: number; read: boolean; again?: boolean;
}
export type LogEvent = ListenEvent | AnswerEvent | SubmitEvent | DraftEvent | LookupEvent | WordEvent | PlayEvent | RoundEvent;
export interface EventPage { server: string; events: LogEvent[]; cursor: number; more: boolean }
export interface AppendResult { server: string; saved: number; rejected: (string | null)[] }
