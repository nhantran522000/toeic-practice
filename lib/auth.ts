// Accounts. Only the owner can create them; nothing is sent by email. Server only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { admin } from 'better-auth/plugins';
import { dataDir } from './data-dir.ts';

const DAY = 86400;

/** Signs the sessions. Made once and kept next to the data, so it never appears in the source or the build. */
function secret() {
  const file = path.join(dataDir(), 'secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8');
}

async function create() {
  const database = new DatabaseSync(path.join(dataDir(), 'accounts.sqlite'));
  database.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  const auth = betterAuth({
    database, secret: secret(),
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8 },
    session: { expiresIn: 90 * DAY, updateAge: DAY },
    rateLimit: { enabled: true, window: 60, max: 100, customRules: { '/sign-in/email': { window: 60, max: 10 } } },
    advanced: { trustedProxyHeaders: true }, // the app only listens on localhost, behind the proxy
    telemetry: { enabled: false },
    plugins: [admin({ bannedUserMessage: 'Tài khoản này đang bị khóa.' })],
  });
  await (await getMigrations(auth.options)).runMigrations();
  const count = database.prepare('SELECT count(*) AS n FROM user');
  return { auth, userCount: () => Number(count.get()!.n) };
}
const shared = globalThis as { accounts?: ReturnType<typeof create> }; // survives hot reloads in development
export const accounts = () => (shared.accounts ??= create());

export interface User { id: string; email: string; name: string; role: string }
export async function currentUser(request: Request): Promise<User | null> {
  const { auth } = await accounts(), session = await auth.api.getSession({ headers: request.headers });
  if (!session) return null;
  const { id, email, name, role } = session.user;
  return { id, email, name, role: role ?? 'user' };
}
export const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });
export const signedOut = () => refuse(401, 'signed out');
