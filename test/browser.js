// Shared setup for the browser tests. TESTS_DIR selects the question bank (default: the sample),
// SHOTS a folder for screenshots, PLAYWRIGHT the Playwright module to load.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.js';

const root = path.join(import.meta.dirname, '..'), load = createRequire(import.meta.url);
export const testsDir = process.env.TESTS_DIR || path.join(root, 'sample');
export const PHONE = { viewport: { width: 375, height: 740 }, deviceScaleFactor: 2 }, DESKTOP = { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' };
export const [firstTest] = JSON.parse(fs.readFileSync(path.join(testsDir, 'index.json')));
export const groups = JSON.parse(fs.readFileSync(path.join(testsDir, `${firstTest.id}.json`))).groups;
export const done = (text) => console.log('ok', text);

export async function setUp({ webDir = path.join(root, 'web') } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-')), errors = [];
  let server, port = 0;
  const start = (db = 'log') => new Promise((resolve) => { server = createServer({ dbFile: path.join(dir, `${db}.sqlite`), webDir, testsDir }).listen(port, '127.0.0.1', () => { ({ port } = server.address()); resolve(); }); });
  const stop = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  await start();
  const browser = await load(process.env.PLAYWRIGHT || 'playwright').chromium.launch(), url = `http://localhost:${port}/`;
  return {
    url, start, stop,
    async open(options) {
      const context = await browser.newContext(options), page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('dialog', (d) => errors.push(`dialog: ${d.message()}`));
      return { context, page };
    },
    events: async () => (await (await fetch(`${url}api/events?after=0`)).json()).events,
    async finish() { await browser.close(); await stop(); assert.deepEqual(errors, []); done('no page errors'); },
  };
}
export async function until(check, what) {
  for (let i = 0; i < 80; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`timed out: ${what}`);
}
export const fits = async (page, what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `horizontal overflow: ${what}`);
export const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
export async function startPart(page, part, mode) {
  await page.click(`[data-test="${firstTest.id}"]`);
  await page.click(`[data-mode="${mode}"]`);
  await page.click(`[data-start="${part}"]`);
}
