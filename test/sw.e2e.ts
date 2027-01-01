// Speaking and Writing: recording, uploading, waiting for a grade, and the scripts that write it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { partsOf } from '../lib/parts.ts';
import type { ResponseEvent } from '../lib/types.ts';
import { DESKTOP, PHONE, done, fits, focusOn, newTest, setUp, shot, signIn, testsDir, until } from './browser.ts';

const app = await setUp(), { page } = await app.open(DESKTOP);
const script = (name: string, args: string[], input = '') => execFileSync(process.execPath, [path.join(import.meta.dirname, `../scripts/${name}.ts`), ...args], { input, encoding: 'utf8', env: { ...process.env, DATA_DIR: path.join(app.dir, 'log'), TESTS_DIR: testsDir }, stdio: ['pipe', 'pipe', 'pipe'] });
const responses = async () => (await app.events()).filter((e): e is ResponseEvent => e.type === 'response');

await signIn(page, app);
await newTest(page, 'SW');
assert.match(await page.textContent('[data-problem]') ?? '', /Chưa có đề nào đủ/); // the sample lacks some parts
await focusOn(page, ['S1', 'S5', 'W1', 'W8'], partsOf('SW'));
await newTest(page, 'SW');
await page.click('[data-try-microphone]');
await page.waitForSelector('[data-try-microphone]:not(:disabled)', { timeout: 12000 });
assert.equal(await page.locator('[data-microphone-failed]').count(), 0);
await page.click('[data-begin]');
await page.waitForSelector('[data-phase=prepare]');
await shot(page, 'speaking');
await page.click('[data-speak]');
await page.waitForSelector('[data-phase=speak]');
await page.waitForTimeout(1500);
await page.click('[data-finish]');
await page.waitForSelector('[data-phase=done]');
let refused = 0;
await page.route('**/api/recordings/*', (route) => (refused++ < 1 ? route.abort() : route.continue()));
await page.click('[data-next]');
await page.waitForSelector('[data-phase=listen]');
await page.waitForSelector('[data-phase=speak]', { timeout: 9000 }); // by itself, after the question and 3 seconds
await page.waitForTimeout(1500);
await page.click('[data-next]'); // moving on keeps what was said
await page.fill('textarea', 'A small house stands on the grass.');
assert.equal(await page.textContent('[data-words]'), '7 từ');
await shot(page, 'writing');
await page.click('[data-submit]');
assert.match(await page.textContent('[data-blanks]') ?? '', /Còn 1 câu/);
await page.click('[data-confirm]');
await page.waitForSelector('[data-item]');
assert.equal((await page.textContent('main') ?? '').match(/Chờ chấm/g)?.length, 3);
await until(async () => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); return JSON.parse(script('grade', ['list'])).filter((r: { recording?: string }) => r.recording?.startsWith('/')).length === 2; }, 'uploads');
done('records with the timing of the test, keeps replies, and retries a failed upload');

const waiting: { response: string; max: number }[] = JSON.parse(script('grade', ['list'])), written = (await responses()).find((r) => r.text)!;
assert.throws(() => script('grade', ['save'], JSON.stringify([{ response: written.id, score: 9, comment: 'x' }])));
assert.throws(() => script('grade', ['save'], JSON.stringify([{ response: 'none', score: 1, comment: 'x' }])));
script('grade', ['save'], JSON.stringify([{ response: written.id, score: 1, comment: 'Thiếu một từ cho sẵn.', sample: 'The house is next to a field.' }]));
script('feedback', [], 'Tuần này viết đều hơn.');
assert.equal(waiting.length, 3);
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
await until(async () => /1\/3, chưa đạt/.test(await page.textContent('main') ?? ''), 'the grade on the device');
await page.click(`[data-item="${written.question}"] > summary`);
assert.match(await page.textContent('[data-grade]') ?? '', /Thiếu một từ/);
await page.click(`[data-item="sw-1-S1"] > summary`);
await until(() => page.evaluate(() => { const a = document.querySelector<HTMLAudioElement>('[data-recording]'); if (!a) return false; a.load(); return new Promise<boolean>((resolve) => { a.onloadedmetadata = () => resolve(true); setTimeout(() => resolve(false), 1000); }); }), 'the recording plays');
await shot(page, 'sw-results');
await page.click('[data-home]');
await page.click('[data-page=dashboard]');
assert.match(await page.textContent('[data-feedback], main') ?? '', /Tuần này viết đều hơn/);
assert.ok(!/Claude/.test(await page.textContent('[data-feedback]') ?? 'Claude')); // any model may have written it
await shot(page, 'dashboard-desktop');
assert.match(script('log', ['7']), /Waiting for a grade: 2/);
await page.click('[data-page=practice]');
assert.match(await page.textContent('[data-choice=practise]') ?? '', /2 câu/); // the failed sentence and the blank essay
done('grades and feedback written on the server reach the device');

const { page: phone } = await app.open(PHONE);
await phone.goto(app.url);
await phone.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
await signIn(phone, app);
await phone.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
await phone.waitForTimeout(1500); // the settings arrive with the first sync
await newTest(phone, 'SW');
await phone.click('[data-try-microphone]');
await phone.waitForSelector('[data-microphone-failed]');
await fits(phone, 'sound check');
await phone.click('[data-begin]');
await phone.click('[data-speak]');
await phone.waitForSelector('[data-phase=failed]');
await fits(phone, 'speaking');
await shot(phone, 'microphone-refused');
await phone.click('[data-submit]');
assert.match(await phone.textContent('[data-blanks]') ?? '', /Còn 4 câu/);
await phone.click('[data-confirm]');
await phone.waitForSelector('[data-item]');
done('without a microphone the test can still be finished');
await app.finish();
