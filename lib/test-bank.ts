import fs from 'node:fs';
import path from 'node:path';

/** The private question bank if present, otherwise the bundled sample. */
export function testsDir(root = /* turbopackIgnore: true */ process.cwd()): string {
  if (process.env.TESTS_DIR) return process.env.TESTS_DIR;
  const bank = path.join(/* turbopackIgnore: true */ root, 'tests-data');
  return fs.existsSync(path.join(bank, 'index.json')) ? bank : path.join(/* turbopackIgnore: true */ root, 'sample');
}
