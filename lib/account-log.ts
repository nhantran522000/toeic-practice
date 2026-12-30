// The log of one account, for the scripts that run on the server next to the app.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataDir } from './data-dir.ts';
import { testsDir } from './test-bank.ts';
import type { LogEvent } from './types.ts';

/** Without an email: the owner of the app. */
export function openAccountLog(email?: string) {
  const accounts = new DatabaseSync(path.join(dataDir(), 'accounts.sqlite'), { readOnly: true });
  const user = email ? accounts.prepare('SELECT id, name FROM user WHERE email=?').get(email.toLowerCase()) : accounts.prepare("SELECT id, name FROM user WHERE role='admin' ORDER BY createdAt LIMIT 1").get();
  accounts.close();
  if (!user) throw new Error(email ? `no account for ${email}` : 'no account yet');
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
