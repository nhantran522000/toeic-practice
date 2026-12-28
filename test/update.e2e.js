// An open app picks up a new version by itself, but never in the middle of a test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PHONE, done, setUp, startPart, until } from './browser.js';

const webDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-')), 'web');
fs.cpSync(path.join(import.meta.dirname, '../web'), webDir, { recursive: true });
const app = await setUp({ webDir }), { page } = await app.open(PHONE);
const release = async (version) => {
  fs.appendFileSync(path.join(webDir, 'style.css'), `\n:root{--version:${version}}`);
  await app.stop();
  await app.start();
  await lookForUpdate();
};
const lookForUpdate = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
// The first check can hit a connection the restart just closed, so ask again; the app itself retries every minute.
const running = (version) => until(async () => {
  try {
    if ((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--version').trim())) === String(version)) return true;
    await lookForUpdate();
  } catch { /* the page is reloading */ }
  return false;
}, `version ${version}`);
const ready = () => page.waitForSelector('html[data-offline-ready]', { state: 'attached' });

await page.goto(app.url);
await ready();
await release(1);
await running(1);
done('updates while idle');

await ready();
await startPart(page, 5, 'exam');
await page.click('[data-option="0"]');
await release(2);
await page.waitForTimeout(2000);
assert.equal(await page.locator('.picked').count(), 1);
await page.click('[data-leave]');
await running(2);
await page.click('[data-draft]');
await page.waitForSelector('.picked');
done('waits until the test is left, and keeps the draft');
await app.finish();
