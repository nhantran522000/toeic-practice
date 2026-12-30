import fs from 'node:fs/promises';
import path from 'node:path';
import { currentUser, refuse, signedOut } from '../../../../lib/auth.ts';
import { sendFile } from '../../../../lib/send-file.ts';
import { testsDir } from '../../../../lib/test-bank.ts';

export const dynamic = 'force-dynamic';
const TYPES: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

/** Recordings and pictures of the question bank. */
export async function GET(request: Request, { params }: { params: Promise<{ test: string; file: string }> }) {
  if (!(await currentUser(request))) return signedOut();
  const { test, file } = await params, type = TYPES[file.match(/^[SW]?\d+\.(\w+)$/)?.[1] ?? ''];
  const body = type && /^[\w-]+$/.test(test) ? await fs.readFile(path.join(/* turbopackIgnore: true */ testsDir(), 'media', test, file)).catch(() => null) : null;
  return body ? sendFile(request, body, type) : refuse(404, 'not found');
}
