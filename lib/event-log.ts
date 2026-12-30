// Append-only event log in SQLite. Server only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppendResult, EventPage, LogEvent } from './types.ts';

const PAGE_SIZE = 2000, BACKUPS_KEPT = 14, BACKUP_CHECK = 3600e3;

function isValid(value: unknown): value is LogEvent {
  if (!value || typeof value !== 'object') return false;
  const e = value as Record<string, unknown>;
  if (typeof e.id !== 'string' || !e.id || e.id.length > 120 || !Number.isFinite(e.t) || typeof e.attempt !== 'string') return false;
  if (e.type === 'answer' || e.type === 'listen') return typeof e.question === 'string' && typeof e.correct === 'boolean' && Number.isFinite(e.seconds);
  if (e.type === 'lookup' || e.type === 'word') return typeof e.word === 'string' && typeof (e.type === 'lookup' ? e.found : e.known) === 'boolean';
  if (e.type === 'play') return typeof e.item === 'string' && typeof e.firstTry === 'boolean' && Number.isFinite(e.seconds);
  if (e.type === 'round') return typeof e.game === 'string';
  return e.type === 'submit' || e.type === 'draft';
}

export function openEventLog(file: string, backupDir?: string) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, t REAL NOT NULL, type TEXT NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  db.prepare('INSERT OR IGNORE INTO meta VALUES(?, ?)').run('server', crypto.randomUUID());
  const server = String(db.prepare("SELECT value FROM meta WHERE key='server'").get()!.value);
  const find = db.prepare('SELECT t, type FROM events WHERE id=?'), remove = db.prepare('DELETE FROM events WHERE id=?');
  const insert = db.prepare('INSERT INTO events(id, t, type, body) VALUES(?, ?, ?, ?)');
  const page = db.prepare('SELECT seq, body FROM events WHERE seq>? ORDER BY seq LIMIT ?');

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
    read(after: number): EventPage {
      const rows = page.all(after, PAGE_SIZE);
      return { server, events: rows.map((r) => JSON.parse(String(r.body))), cursor: Number(rows.at(-1)?.seq ?? after), more: rows.length === PAGE_SIZE };
    },
    append(list: unknown[]): AppendResult {
      let saved = 0;
      const rejected: (string | null)[] = [];
      db.exec('BEGIN');
      try {
        for (const e of list) {
          if (!isValid(e)) { rejected.push((e as { id?: string } | null)?.id ?? null); continue; }
          const existing = find.get(e.id);
          // Events are immutable, except drafts, where the newest version wins.
          if (existing && !(existing.type === 'draft' && e.type === 'draft' && e.t > Number(existing.t))) continue;
          if (existing) remove.run(e.id);
          insert.run(e.id, e.t, e.type, JSON.stringify(e));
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
    const dir = process.env.DATA_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), 'data');
    fs.mkdirSync(dir, { recursive: true });
    shared.eventLog = openEventLog(path.join(dir, 'log.sqlite'), path.join(dir, 'backups'));
  }
  return shared.eventLog;
}
