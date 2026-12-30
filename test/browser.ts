// Shared setup for the browser tests, which run against the production build (`npm run build` first).
// TESTS_DIR selects the question bank (default: the sample), SHOTS a folder for screenshots,
// PLAYWRIGHT the Playwright module to load.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { EventPage, Group, LogEvent, Part, TestEntry } from '../lib/types.ts';

/* The parts of Playwright used here; it is not a dependency of this project. */
export interface Locator {
  click(): Promise<void>; count(): Promise<number>;
}
export interface Page {
  goto(url: string): Promise<unknown>; reload(): Promise<unknown>; click(selector: string): Promise<void>; dblclick(selector: string): Promise<void>;
  textContent(selector: string): Promise<string | null>; getAttribute(selector: string, name: string): Promise<string | null>; isDisabled(selector: string): Promise<boolean>; isVisible(selector: string): Promise<boolean>;
  waitForSelector(selector: string, options?: { state?: 'attached' | 'detached'; timeout?: number }): Promise<unknown>; waitForTimeout(ms: number): Promise<void>;
  locator(selector: string, options?: { hasText?: string }): Locator; evaluate<T>(fn: () => T): Promise<T>;
  screenshot(options: { path: string }): Promise<unknown>; setDefaultTimeout(ms: number): void;
  on(event: 'pageerror', listener: (e: Error) => void): void; on(event: 'dialog', listener: (d: { message(): string }) => void): void;
}
export interface Context {
  newPage(): Promise<Page>; setOffline(offline: boolean): Promise<void>;
  clock: { install(options: { time: number }): Promise<void>; fastForward(ms: number): Promise<void> };
}
interface Browser { newContext(options: Device): Promise<Context>; close(): Promise<void> }
export type Device = typeof PHONE | typeof DESKTOP;

const root = path.join(import.meta.dirname, '..'), load = createRequire(import.meta.url), build = path.join(root, '.next/standalone');
export const testsDir = process.env.TESTS_DIR || path.join(root, 'sample');
export const PHONE = { viewport: { width: 375, height: 740 }, deviceScaleFactor: 2 }, DESKTOP = { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' };
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(testsDir, file), 'utf8'));
export const [firstTest] = readJson('index.json') as TestEntry[];
export const groups: Group[] = readJson(`${firstTest.id}.json`).groups;
export const done = (text: string) => console.log('ok', text);

const freePort = () => new Promise<number>((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => resolve(port)); }); });

export async function setUp({ appDir = build, bank = testsDir } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-')), port = await freePort(), url = `http://localhost:${port}/`, errors: string[] = [];
  let server: ChildProcess;
  const start = async (db = 'log') => {
    server = spawn(process.execPath, [path.join(appDir, 'server.js')], { env: { ...process.env, PORT: String(port), HOSTNAME: '127.0.0.1', DATA_DIR: path.join(dir, db), TESTS_DIR: bank }, stdio: ['ignore', 'ignore', 'inherit'] });
    await until(() => fetch(`${url}api/events`).then((r) => r.ok, () => false), 'server start');
  };
  const stop = () => new Promise<void>((resolve) => { server.once('exit', () => resolve()); server.kill('SIGKILL'); });
  await start();
  process.on('exit', () => server.kill('SIGKILL'));
  const browser: Browser = await load(process.env.PLAYWRIGHT || 'playwright').chromium.launch();
  return {
    url, start, stop,
    async open(options: Device) {
      const context = await browser.newContext(options), page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('dialog', (d) => errors.push(`dialog: ${d.message()}`));
      return { context, page };
    },
    events: async (): Promise<LogEvent[]> => ((await (await fetch(`${url}api/events?after=0`)).json()) as EventPage).events,
    async finish() { await browser.close(); await stop(); assert.deepEqual(errors, []); done('no page errors'); },
  };
}
export async function until(check: () => Promise<boolean>, what: string) {
  for (let i = 0; i < 80; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`timed out: ${what}`);
}
export const fits = async (page: Page, what: string) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `horizontal overflow: ${what}`);
export const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); };
export async function startPart(page: Page, part: Part, mode: 'easy' | 'steps' | 'exam') {
  await page.click(`[data-test="${firstTest.id}"]`);
  await page.click(`[data-mode="${mode}"]`);
  await page.click(`[data-start="${part}"]`);
}
