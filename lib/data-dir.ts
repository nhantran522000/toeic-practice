import fs from 'node:fs';
import path from 'node:path';

/** Where the log, the accounts and the recordings live. Server only. */
export function dataDir(...parts: string[]): string {
  const dir = path.join(process.env.DATA_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), 'data'), ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
