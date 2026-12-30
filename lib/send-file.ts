/** Answers with a file, or the requested part of it: Safari only plays audio from a server that answers range requests. */
export function sendFile(request: Request, body: Buffer, type: string): Response {
  const headers: Record<string, string> = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=604800' };
  const range = request.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/);
  if (!range || (!range[1] && !range[2])) return new Response(new Uint8Array(body), { headers });
  const last = body.length - 1, from = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2])), to = range[1] && range[2] ? Math.min(Number(range[2]), last) : last;
  if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${body.length}` } });
  return new Response(new Uint8Array(body.subarray(from, to + 1)), { status: 206, headers: { ...headers, 'content-range': `bytes ${from}-${to}/${body.length}` } });
}
