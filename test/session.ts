// Makes the account and session that signing in with Google leaves behind, since tests cannot use Google.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface Person { id: string; name: string; email: string }
/** `dataDir`: of a server that has already created its tables. The production build uses secure cookies. */
export function createSession(dataDir: string, { id, name, email }: Person, production = true) {
  const db = new DatabaseSync(path.join(dataDir, 'accounts.sqlite')), now = new Date().toISOString(), token = crypto.randomBytes(16).toString('hex');
  db.exec('PRAGMA busy_timeout=5000');
  db.prepare('INSERT OR IGNORE INTO user(id, name, email, emailVerified, createdAt, updatedAt) VALUES(?, ?, ?, 1, ?, ?)').run(id, name, email, now, now);
  db.prepare('INSERT INTO session(id, token, userId, expiresAt, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), token, id, new Date(Date.now() + 864e5).toISOString(), now, now);
  db.close();
  const signature = crypto.createHmac('sha256', fs.readFileSync(path.join(dataDir, 'secret'), 'utf8')).update(token).digest('base64');
  return { name: `${production ? '__Secure-' : ''}better-auth.session_token`, value: encodeURIComponent(`${token}.${signature}`) };
}
