// Append-only event log in SQLite. Server only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { dataDir } from './data-dir.ts';
import type { AppendResult, EventPage } from './types.ts';

const PAGE_SIZE = 2000, BACKUPS_KEPT = 14, BACKUP_CHECK = 3600e3;

const base = { id: z.string().min(1).max(160), t: z.number(), attempt: z.string() };
const answered = { ...base, question: z.string(), correct: z.boolean(), seconds: z.number() }, parts = z.array(z.union([z.string(), z.number()]));
/** What a browser may send. Unknown fields are kept. Grades and feedback are only written by scripts on the server. */
const Event = z.discriminatedUnion('type', [
  z.looseObject({ type: z.literal('answer'), ...answered }),
  z.looseObject({ type: z.literal('listen'), ...answered }),
  z.looseObject({ type: z.literal('response'), ...base, question: z.string(), seconds: z.number(), text: z.string().max(20000).optional(), recording: z.string().max(64).optional() }),
  z.looseObject({ type: z.literal('settings'), ...base, LR: parts, SW: parts }),
  z.looseObject({ type: z.literal('submit'), ...base }),
  z.looseObject({ type: z.literal('draft'), ...base }),
  // Written by earlier versions of the app; a device may still hold unsent ones.
  z.looseObject({ type: z.literal('lookup'), ...base, word: z.string(), found: z.boolean() }),
  z.looseObject({ type: z.literal('word'), ...base, word: z.string(), known: z.boolean() }),
  z.looseObject({ type: z.literal('play'), ...base, item: z.string(), firstTry: z.boolean(), seconds: z.number() }),
  z.looseObject({ type: z.literal('round'), ...base, game: z.string() }),
]);

const TABLE = 'events(seq INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, id TEXT NOT NULL, t REAL NOT NULL, type TEXT NOT NULL, body TEXT NOT NULL, UNIQUE(user, id))';
/** Logs from before there were accounts have no owner; `claim` gives them to the first account. */
function addOwners(db: DatabaseSync, backupDir?: string) {
  if (db.prepare("SELECT 1 FROM pragma_table_info('events') WHERE name='user'").get()) return;
  if (backupDir) {
    fs.mkdirSync(backupDir, { recursive: true });
    const copy = path.join(backupDir, 'before-accounts.sqlite');
    if (!fs.existsSync(copy)) db.prepare('VACUUM INTO ?').run(copy);
  }
  db.exec(`BEGIN; ALTER TABLE events RENAME TO old_events; CREATE TABLE ${TABLE};
    INSERT INTO events(seq, user, id, t, type, body) SELECT seq, '', id, t, type, body FROM old_events; DROP TABLE old_events; COMMIT;`);
}

export function openEventLog(file: string, backupDir?: string) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS ${TABLE};
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  addOwners(db, backupDir);
  db.prepare('INSERT OR IGNORE INTO meta VALUES(?, ?)').run('server', crypto.randomUUID());
  const server = String(db.prepare("SELECT value FROM meta WHERE key='server'").get()!.value);
  const find = db.prepare('SELECT t, type FROM events WHERE user=? AND id=?'), remove = db.prepare('DELETE FROM events WHERE user=? AND id=?');
  const insert = db.prepare('INSERT INTO events(user, id, t, type, body) VALUES(?, ?, ?, ?, ?)');
  const page = db.prepare('SELECT seq, body FROM events WHERE user=? AND seq>? ORDER BY seq LIMIT ?');

  function backUp(dir: string) {
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `log-${new Date().toISOString().slice(0, 10)}.sqlite`);
    if (!fs.existsSync(target)) db.prepare('VACUUM INTO ?').run(target);
    const old = fs.readdirSync(dir).filter((f) => /^log-\d{4}-\d\d-\d\d\.sqlite$/.test(f)).sort().slice(0, -BACKUPS_KEPT);
    for (const f of old) fs.unlinkSync(path.join(dir, f));
  }
  let timer: NodeJS.Timeout | undefined;
  if (backupDir) {
    backUp(backupDir);
    timer = setInterval(() => { try { backUp(backupDir); } catch (error) { console.error('Backup failed:', error); } }, BACKUP_CHECK);
    timer.unref();
  }

  return {
    read(user: string, after: number): EventPage {
      const rows = page.all(user, after, PAGE_SIZE);
      return { server, events: rows.map((r) => JSON.parse(String(r.body))), cursor: Number(rows.at(-1)?.seq ?? after), more: rows.length === PAGE_SIZE };
    },
    /** Gives the log from before there were accounts to its owner. */
    claim(user: string) { return Number(db.prepare("UPDATE events SET user=? WHERE user=''").run(user).changes); },
    append(user: string, list: unknown[]): AppendResult {
      let saved = 0;
      const rejected: (string | null)[] = [];
      db.exec('BEGIN');
      try {
        for (const raw of list) {
          const parsed = Event.safeParse(raw);
          if (!parsed.success) { rejected.push((raw as { id?: string } | null)?.id ?? null); continue; }
          const e = parsed.data;
          const existing = find.get(user, e.id);
          // Events are immutable, except drafts, where the newest version wins.
          if (existing && !(existing.type === 'draft' && e.type === 'draft' && e.t > Number(existing.t))) continue;
          if (existing) remove.run(user, e.id);
          insert.run(user, e.id, e.t, e.type, JSON.stringify(raw));
          saved++;
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return { server, saved, rejected };
    },
    close() { clearInterval(timer); db.close(); },
  };
}

type EventLog = ReturnType<typeof openEventLog>;
const shared = globalThis as { eventLog?: EventLog }; // survives hot reloads in development

export function eventLog(): EventLog {
  if (!shared.eventLog) {
    const dir = dataDir();
    shared.eventLog = openEventLog(path.join(dir, 'log.sqlite'), path.join(dir, 'backups'));
  }
  return shared.eventLog;
}
