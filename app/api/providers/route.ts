import { googleApp } from '../../../lib/auth.ts';

export const dynamic = 'force-dynamic';
/** Which ways to sign in this server offers besides a password. */
export const GET = () => Response.json({ google: Boolean(googleApp()) }, { headers: { 'cache-control': 'no-store' } });
