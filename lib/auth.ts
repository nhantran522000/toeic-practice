// Accounts. Anyone can sign up, with a password or with Google; nothing is sent by email. Server only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { dataDir } from './data-dir.ts';

const DAY = 86400;

/** Signs the sessions. Made once and kept next to the data, so it never appears in the source or the build. */
function secret() {
  const file = path.join(dataDir(), 'secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8');
}
/** The OAuth client as downloaded from Google Cloud, saved as `google.json` in the data folder. Without it there is no Google button. */
export function googleApp() {
  const file = path.join(dataDir(), 'google.json');
  if (!fs.existsSync(file)) return;
  const { web } = JSON.parse(fs.readFileSync(file, 'utf8')) as { web: { client_id: string; client_secret: string } };
  return { clientId: web.client_id, clientSecret: web.client_secret, prompt: 'select_account' as const };
}

async function create() {
  const database = new DatabaseSync(path.join(dataDir(), 'accounts.sqlite'));
  database.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  const google = googleApp();
  const auth = betterAuth({
    database, secret: secret(),
    // Emails are not verified, so Google never joins a password account by itself: whoever took the address first would get in.
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    socialProviders: google && { google },
    session: { expiresIn: 90 * DAY, updateAge: DAY },
    rateLimit: { enabled: true, window: 60, max: 100, customRules: { '/sign-in/email': { window: 60, max: 10 }, '/sign-up/email': { window: 60, max: 5 } } },
    advanced: { trustedProxyHeaders: true }, // the app only listens on localhost, behind the proxy
    telemetry: { enabled: false },
  });
  await (await getMigrations(auth.options)).runMigrations();
  return { auth };
}
const shared = globalThis as { accounts?: ReturnType<typeof create> }; // survives hot reloads in development
export const accounts = () => (shared.accounts ??= create());

/** `x-account` names the account whose data the device holds, so that it never ends up in another one. */
export async function currentUser(request: Request): Promise<{ id: string } | null> {
  const { auth } = await accounts(), session = await auth.api.getSession({ headers: request.headers }), expected = request.headers.get('x-account');
  return session && (!expected || expected === session.user.id) ? { id: session.user.id } : null;
}
export const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });
export const signedOut = () => refuse(401, 'signed out');
