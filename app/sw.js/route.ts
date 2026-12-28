import { serviceWorkerSource } from '../../lib/service-worker.ts';

export const dynamic = 'force-dynamic';
let source: string | undefined; // the files only change with a new deployment, which restarts the server

export function GET() {
  source ??= serviceWorkerSource(/* turbopackIgnore: true */ process.cwd());
  return new Response(source, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } });
}
