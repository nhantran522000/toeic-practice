export type Difficulty = 1 | 2 | 3;
export type Color = 'y' | 'b' | 'g' | 'p';
export type Option = [word: string, partOfSpeech: string, meaning: string];

// The question bank, as stored in files.
export type ReadPart = 5 | 6 | 7;
export type ListenPart = 1 | 2 | 3 | 4;
/** Speaking and Writing, by the number of the first question. */
export type SwPart = 'S1' | 'S3' | 'S5' | 'S8' | 'S11' | 'W1' | 'W6' | 'W8';
export type PartId = ListenPart | ReadPart | SwPart;
export type Section = 'LR' | 'SW';

export interface Mark { text: string; color: Color | ''; clue: boolean; strike: boolean; note: string }
/** A Part 5 question explained step by step. Words between asterisks are English. An empty `drop`: the formula gives the answer directly. */
export interface Guide {
  why: string; formulas: string[]; clues: { text: string; note: string }[];
  drop: { options: string; reason: string }[]; pick: string; translation?: string;
}
export interface Question {
  n: number; text: string; options: Option[]; answer: number;
  kind: string; steps: string[]; explanation: string; marks: Mark[]; difficulty?: Difficulty; guide?: Guide;
}
export interface Group { part: ReadPart; passage: string; questions: Question[] }
export interface Test { id: string; title: string; groups: Group[] }
/** `exercise`: a short set that Claude wrote for the learner. Its counts are 0, so that it is never picked as a test. */
export interface TestEntry { id: string; title: string; counts: Record<ReadPart, number>; exercise?: boolean }
/** `lines` are what the recording says for each option; Part 2 also has the spoken `question`. `seconds`: length of the recording. */
export interface ListenQuestion { n: number; part: 1 | 2; answer: number; audio: string; seconds?: number; image?: string; question?: string; lines: string[] }
/** `line`: index of the sentence that gives the answer, when it is known. */
export interface TalkQuestion { n: number; text: string; options: string[]; answer: number; line?: number }
/** A conversation or talk of Parts 3 and 4. `lines` are its sentences as [start, end, text], in seconds. */
export interface Talk { part: 3 | 4; audio: string; seconds?: number; image?: string; lines: [number, number, string][]; questions: TalkQuestion[] }
export interface ListenTest { id: string; title: string; questions: ListenQuestion[]; talks: Talk[] }
export interface SwItem { part: SwPart; n: number; text: string; context?: string; image?: string; audio?: string }
export interface SwTest { id: string; title: string; items: SwItem[] }

/** One page of a test: what is shown or played, and the questions about it. */
export interface Screen { key: string; test: string; part: PartId; passage?: string; image?: string; audio?: string; seconds?: number; questions: ExamQuestion[] }
/** Without an `answer`, the reply is spoken or written and waits for a grade. */
export interface ExamQuestion { id: string; n: number; part: PartId; text: string; options: string[]; answer?: number; kind: string }

// The event log.
interface BaseEvent { id: string; t: number; device: string; attempt: string }
export type Mode = 'exam' | 'practice';
/** Kinds of practice the app no longer offers; their answers stay in the log. */
type OldMode = 'steps' | 'easy' | 'similar' | 'find' | 'retry' | 'review';
export interface AnswerEvent extends BaseEvent { type: 'answer'; mode: Mode | OldMode; question: string; part: ListenPart | ReadPart; kind: string; choice: number | null; correct: boolean; seconds: number }
/** A spoken or written reply. `recording` is the id of an uploaded file. */
export interface ResponseEvent extends BaseEvent { type: 'response'; mode: Mode; question: string; part: SwPart; text?: string; recording?: string; seconds: number }
/** Written on the server by scripts/grade.ts. */
export interface GradeEvent extends BaseEvent { type: 'grade'; response: string; score: number; max: number; passed: boolean; comment: string; sample?: string }
/** Written on the server, by hand with scripts/feedback.ts or every night by scripts/coach.ts, which adds the attempts it looked at and the name of the model. */
export interface FeedbackEvent extends BaseEvent { type: 'feedback'; text: string; attempts?: string[]; model?: string }
export interface SettingsEvent extends BaseEvent { type: 'settings'; LR: PartId[]; SW: PartId[] }
export interface SubmitEvent extends BaseEvent { type: 'submit'; test: string; section?: Section; parts?: PartId[]; part?: ReadPart | 'all'; correct: number; total: number; seconds: number; style?: 'steps' | 'easy' }
/** A choice, a written text, or the id of a recording, by question id. */
export type Reply = { choice: number } | { text: string } | { recording: string };
/** One thing the learner did during a test. `on` is a question for `choose`, `flag` and `unflag`, otherwise the key of the screen that was open. `detail`: the option, or the selected text. */
export type Action = 'start' | 'open' | 'choose' | 'flag' | 'unflag' | 'note' | 'reveal' | 'select' | 'away' | 'back' | 'leave' | 'submit';
export type Step = [t: number, action: Action, on: string, detail?: number | string];
/** Saved while a test is open, and once more when it is submitted. `notes`: by the key of the screen. */
export interface DraftEvent extends BaseEvent {
  type: 'draft'; test: string; section?: Section; parts?: PartId[]; answers: Record<string, Reply>;
  position: number; times: Record<string, number>; flags?: string[]; heard?: string[]; notes?: Record<string, string>; trace?: Step[]; discarded?: boolean;
}
/** One look at a word during practice; `word` is in lower case. */
export interface RecallEvent extends BaseEvent { type: 'recall'; word: string; known: boolean }
/** A missed question on the results page: tried again, or (`choice` null) only looked up. Never part of a score. */
export interface RedoEvent extends BaseEvent { type: 'redo'; question: string; choice: number | null; correct: boolean }
interface OldListenEvent extends BaseEvent { type: 'listen'; question: string; part: ListenPart; choice: number; correct: boolean; seconds: number }
interface OldEvent extends BaseEvent { type: 'lookup' | 'word' | 'play' | 'round' }
export type LogEvent = AnswerEvent | ResponseEvent | GradeEvent | FeedbackEvent | SettingsEvent | SubmitEvent | DraftEvent | RecallEvent | RedoEvent | OldListenEvent | OldEvent;
export interface EventPage { server: string; events: LogEvent[]; cursor: number; more: boolean }
export interface AppendResult { server: string; saved: number; rejected: (string | null)[] }
