// Spoken replies, one file each, in a folder per account.
import fs from 'node:fs/promises';
import path from 'node:path';
import { currentUser, refuse, signedOut } from '../../../../lib/auth.ts';
import { dataDir } from '../../../../lib/data-dir.ts';
import { sendFile } from '../../../../lib/send-file.ts';

export const dynamic = 'force-dynamic';
const MAX_SIZE = 20 << 20, TYPES: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'm4a' };
type Context = { params: Promise<{ id: string }> };
const isId = (id: string) => /^[\w-]{8,64}$/.test(id);

export async function PUT(request: Request, { params }: Context) {
  const user = await currentUser(request), { id } = await params, extension = TYPES[request.headers.get('content-type')?.split(';')[0] ?? ''];
  if (!user) return signedOut();
  if (!isId(id) || !extension) return refuse(400, 'not a recording');
  if (Number(request.headers.get('content-length')) > MAX_SIZE) return refuse(413, 'too large');
  const body = new Uint8Array(await request.arrayBuffer());
  if (!body.length || body.length > MAX_SIZE) return refuse(body.length ? 413 : 400, 'wrong size');
  const file = path.join(/* turbopackIgnore: true */ dataDir('recordings', user.id), `${id}.${extension}`);
  await fs.writeFile(`${file}.part`, body);
  await fs.rename(`${file}.part`, file); // a broken upload never looks finished
  return Response.json({ ok: true });
}
export async function GET(request: Request, { params }: Context) {
  const user = await currentUser(request), { id } = await params;
  if (!user) return signedOut();
  if (!isId(id)) return refuse(404, 'not found');
  for (const [type, extension] of Object.entries(TYPES)) {
    const body = await fs.readFile(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ dataDir('recordings', user.id), `${id}.${extension}`)).catch(() => null);
    if (body) return sendFile(request, body, type);
  }
  return refuse(404, 'not found');
}
