import fs from 'node:fs/promises';
import path from 'node:path';
import { testsDir } from '../../../lib/test-bank.ts';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params, missing = () => Response.json({ error: 'not found' }, { status: 404 });
  if (!/^[\w-]+\.json$/.test(file)) return missing();
  try {
    const body = await fs.readFile(path.join(/* turbopackIgnore: true */ testsDir(), file), 'utf8');
    return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-cache' } });
  } catch { return missing(); }
}
