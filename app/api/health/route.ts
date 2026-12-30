import { eventLog } from '../../../lib/event-log.ts';

export const dynamic = 'force-dynamic';
export function GET() {
  eventLog();
  return Response.json({ ok: true });
}
