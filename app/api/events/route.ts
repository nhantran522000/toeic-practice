import { eventLog } from '../../../lib/event-log.ts';

export const dynamic = 'force-dynamic';
const MAX_BODY = 8 << 20, NO_STORE = { headers: { 'cache-control': 'no-store' } };
const refuse = (status: number, error: string) => Response.json({ error }, { status });

export function GET(request: Request) {
  const after = Number(new URL(request.url).searchParams.get('after')) || 0;
  return Response.json(eventLog().read(after), NO_STORE);
}

export async function POST(request: Request) {
  // Requiring JSON makes browsers preflight cross-site requests, which are then refused.
  if (!request.headers.get('content-type')?.startsWith('application/json')) return refuse(415, 'expected JSON');
  if (Number(request.headers.get('content-length')) > MAX_BODY) return refuse(413, 'too large');
  const body = await request.text();
  if (body.length > MAX_BODY) return refuse(413, 'too large');
  let list: unknown;
  try { list = JSON.parse(body); } catch { return refuse(400, 'invalid JSON'); }
  if (!Array.isArray(list)) return refuse(400, 'expected an array');
  return Response.json(eventLog().append(list), NO_STORE);
}
