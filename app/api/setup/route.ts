// The first visitor of a new server creates the owner's account. After that this route is closed.
import { z } from 'zod';
import { accounts, refuse } from '../../../lib/auth.ts';
import { eventLog } from '../../../lib/event-log.ts';

export const dynamic = 'force-dynamic';
const Body = z.object({ name: z.string().trim().min(1).max(80), email: z.email(), password: z.string().min(8).max(128) });
let creating = false;

export async function GET() {
  return Response.json({ needed: (await accounts()).userCount() === 0 }, { headers: { 'cache-control': 'no-store' } });
}
export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return refuse(415, 'expected JSON');
  const body = Body.safeParse(await request.json().catch(() => null)), { auth, userCount } = await accounts();
  if (creating || userCount() > 0) return refuse(403, 'already set up');
  if (!body.success) return refuse(400, 'invalid account');
  creating = true;
  try {
    const { user } = await auth.api.createUser({ body: { ...body.data, role: 'admin' } });
    eventLog().claim(user.id);
    return Response.json({ ok: true });
  } finally { creating = false; }
}
