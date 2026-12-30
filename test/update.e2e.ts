// An open app picks up a new version by itself, but never in the middle of a test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { partsOf } from '../lib/parts.ts';
import { PHONE, done, setUp, focusOn, newTest, signIn, until } from './browser.ts';

const appDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'app-')), 'app'), chunks = path.join(appDir, '.next/static/chunks');
fs.cpSync(path.join(import.meta.dirname, '../.next/standalone'), appDir, { recursive: true, verbatimSymlinks: true });
const stylesheet = path.join(chunks, fs.readdirSync(chunks).find((f) => f.endsWith('.css'))!);
const app = await setUp({ appDir }), { page } = await app.open(PHONE);
const release = async (version: number) => {
  fs.appendFileSync(stylesheet, `\n:root{--version:${version}}`);
  await app.stop();
  await app.start();
  await lookForUpdate();
};
const lookForUpdate = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
// The first check can hit a connection the restart just closed, so ask again; the app itself retries every minute.
const running = (version: number) => until(async () => {
  try {
    if ((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--version').trim())) === String(version)) return true;
    await lookForUpdate();
  } catch { /* the page is reloading */ }
  return false;
}, `version ${version}`);
const ready = () => page.waitForSelector('html[data-offline-ready]', { state: 'attached' });

await signIn(page, app.url);
await ready();
await release(1);
await running(1);
done('updates while idle');

await ready();
await focusOn(page, [5], partsOf('LR'));
await newTest(page, 'LR');
await page.click('[data-option="0"]');
await release(2);
await page.waitForTimeout(2000);
assert.equal(await page.locator('[data-option]:checked').count(), 1);
await page.click('[data-leave]');
await running(2);
await page.click('[data-page=practice]');
await page.click('[data-choice=continue]');
await page.click('[data-choice=LR]');
await page.waitForSelector('[data-option]:checked');
done('waits until the test is left, and keeps the draft');
await app.finish();
