// Runs the production build on localhost. DATA_DIR, TESTS_DIR and PORT can be overridden.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { testsDir } from '../lib/test-bank.ts';

const root = path.join(import.meta.dirname, '..');
const child = spawn(process.execPath, [path.join(root, '.next/standalone/server.js')], {
  stdio: 'inherit',
  env: { PORT: '8787', DATA_DIR: path.join(root, 'data'), TESTS_DIR: testsDir(root), ...process.env, HOSTNAME: '127.0.0.1' },
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));
