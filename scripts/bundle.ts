// Completes the standalone build with the files Next.js leaves out, so the folder can be copied and run as is.
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..'), out = path.join(root, '.next/standalone');
for (const [from, to] of [['.next/static', '.next/static'], ['public', 'public'], ['sample', 'sample'], ['lib', 'lib'], ...['log', 'feedback', 'grade', 'coach'].map((name) => [`scripts/${name}.ts`, `scripts/${name}.ts`])]) {
  fs.rmSync(path.join(out, to), { recursive: true, force: true });
  fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });
}
// Image optimisation is off, and these binaries only fit the machine that built them.
for (const unused of ['@img', 'sharp']) fs.rmSync(path.join(out, 'node_modules', unused), { recursive: true, force: true });
