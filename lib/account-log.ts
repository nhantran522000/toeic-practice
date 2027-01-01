// The log of one account, for the scripts that run on the server next to the app.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataDir } from './data-dir.ts';
import { ALL_PARTS } from './parts.ts';
import { buildScreens, solutionOf, splitId, type Sources } from './screens.ts';
import { testsDir } from './test-bank.ts';
import type { ExamQuestion, ListenTest, LogEvent, Question, Screen, SwTest, Test } from './types.ts';

/** The email may be left out while there is only one account. */
export function openAccountLog(email?: string) {
  const accounts = new DatabaseSync(path.join(dataDir(), 'accounts.sqlite'), { readOnly: true });
  const users = accounts.prepare('SELECT id, name, email FROM user ORDER BY createdAt').all(), user = email ? users.find((u) => u.email === email.toLowerCase()) : users.length === 1 && users[0];
  accounts.close();
  if (!user) throw new Error(`which account? ${users.map((u) => u.email).join(', ') || 'there are none yet'}`);
  const id = String(user.id), db = new DatabaseSync(path.join(dataDir(), 'log.sqlite'));
  db.exec('PRAGMA busy_timeout=5000');
  return {
    name: String(user.name),
    events: db.prepare('SELECT body FROM events WHERE user=? ORDER BY seq').all(id).map((r) => JSON.parse(String(r.body)) as LogEvent),
    recordingFile: (recording: string) => ['m4a', 'webm'].map((x) => path.join(dataDir('recordings', id), `${recording}.${x}`)).find((f) => fs.existsSync(f)),
    /** Adds events of the server's own; devices receive them with their next sync. */
    add(events: LogEvent[]) {
      const insert = db.prepare('INSERT INTO events(user, id, t, type, body) VALUES(?, ?, ?, ?, ?)');
      db.exec('BEGIN');
      try { for (const e of events) insert.run(id, e.id, e.t, e.type, JSON.stringify(e)); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    close: () => db.close(),
  };
}
export const serverEvent = (kind: string) => ({ id: `${kind}-${crypto.randomUUID()}`, t: Date.now(), device: 'server', attempt: kind });
export function readBank<T>(name: string): T | undefined {
  const file = path.join(testsDir(path.join(import.meta.dirname, '..')), `${name}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined;
}

/** `solution`: Parts 5 to 7 only. `spoken`: what the recording says, which the app itself never shows. */
export interface Found { question: ExamQuestion; screen: Screen; solution?: Question; spoken?: string }
/** Looks questions up in the bank; each test is read once. */
export function questionFinder(): (id: string) => Found | undefined {
  const tests = new Map<string, { sources: Sources; screens: Screen[] }>(), listening = readBank<ListenTest[]>('listening') ?? [], sw = readBank<SwTest[]>('sw') ?? [];
  const load = (id: string) => { const sources = { reading: readBank<Test>(id), listening: listening.find((t) => t.id === id), sw: sw.find((t) => t.id === id) }; return { sources, screens: buildScreens(sources, ALL_PARTS) }; };
  return (id) => {
    const [test] = splitId(id), { sources, screens } = tests.get(test) ?? load(test);
    tests.set(test, { sources, screens });
    for (const screen of screens) { const question = screen.questions.find((q) => q.id === id); if (question) return { question, screen, solution: solutionOf(id, sources), spoken: spokenIn(question.n, sources) }; }
  };
}
function spokenIn(n: number, { listening }: Sources) {
  const question = listening?.questions.find((q) => q.n === n), talk = listening?.talks.find((t) => t.questions.some((q) => q.n === n));
  if (question) return [question.question, ...question.lines.map((line, i) => `${'ABCD'[i]}. ${line}`)].filter(Boolean).join('\n');
  return talk?.lines.map((line) => line[2]).join('\n');
}
