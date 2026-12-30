// Listening on a phone and a desktop: play, answer, read along, repeat the missed question, carry on later.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ListenEvent, ListenTest } from '../lib/types.ts';
import { DESKTOP, PHONE, done, firstTest, fits, setUp, shot, testsDir, until } from './browser.ts';

const bank = fs.mkdtempSync(path.join(os.tmpdir(), 'bank-')), media = path.join(bank, 'media', firstTest.id);
fs.cpSync(testsDir, bank, { recursive: true, filter: (f) => !f.includes('media') });
fs.mkdirSync(media, { recursive: true });
const frame = Buffer.alloc(104);
frame.set([0xff, 0xfb, 0x10, 0xc4]); // one silent MP3 frame, 26 ms
const listening: ListenTest[] = [{ id: firstTest.id, title: firstTest.title, questions: Array.from({ length: 14 }, (_, i) => ({
  n: i + 1, part: i < 6 ? 1 : 2, answer: i % 3, audio: `${i + 1}.mp3`, ...(i < 6 ? { image: `${i + 1}.png` } : { question: 'When does the shop open on Monday?' }),
  lines: ['At nine in the morning.', 'Yes, it is open.', 'A shop is being painted.', 'On the corner.'].slice(0, i < 6 ? 4 : 3),
})) }];
for (const q of listening[0].questions) {
  if (q.n !== 5) fs.writeFileSync(path.join(media, q.audio), Buffer.concat(Array(400).fill(frame)));
  if (q.image) fs.copyFileSync(path.join(import.meta.dirname, '../public/icon-512.png'), path.join(media, q.image));
}
fs.writeFileSync(path.join(bank, 'listening.json'), JSON.stringify(listening));

const app = await setUp({ bank }), { page } = await app.open(PHONE);
const heard = async () => (await app.events()).filter((e): e is ListenEvent => e.type === 'listen');
const playing = () => until(() => page.evaluate(() => { const a = document.querySelector('audio')!; return !a.paused && a.currentTime > 0; }), 'sound');
await page.goto(app.url);
assert.match((await page.textContent('[data-listen]'))!, /Nghe 6 câu/);
await page.click('[data-listen]');
assert.equal(await page.isDisabled('[data-option="0"]'), true, 'nothing to choose before listening');
await fits(page, 'before listening');
for (const q of listening[0].questions.slice(0, 6)) {
  if (q.n === 1) await page.click('[data-play]');
  if (q.n === 5) { await page.waitForSelector('.notice.bad'); assert.match((await page.textContent('.notice.bad'))!, /Chưa phát được/); } else await playing(); // later questions start by themselves
  assert.equal(await page.locator('.options .en').count(), 0, 'the text is hidden');
  if (q.n === 2) { await page.click('[data-read]'); assert.equal(await page.locator('.options .en').count(), 4); }
  if (q.n === 3) await page.click('[data-slow]');
  await page.click(`[data-option="${q.n === 1 ? 1 : q.answer}"]`);
  assert.equal(await page.locator('.options .right .en').count(), 1);
  if (q.n === 1) { assert.match((await page.textContent('.notice'))!, /Đáp án là A/); await fits(page, 'answered'); await shot(page, 'listen-1'); }
  if (q.n === 4) assert.equal(await page.evaluate(() => document.querySelector('audio')!.playbackRate), 0.75, 'slow speed is kept');
  await page.click('[data-next]');
}
done('round: sound starts with each question, a missing file is reported');

await page.waitForSelector('[data-missed]');
await shot(page, 'listen-end');
for (let i = 0; i < 2; i++) { // missing it again must start another round
  await page.click('[data-missed]');
  await page.click('[data-play]');
  await page.click('[data-option="1"]');
  await page.click('[data-next]');
}
await page.click('[data-missed]');
await page.click('[data-play]');
await page.click('[data-option="0"]');
await page.click('[data-next]');
await page.waitForSelector('[data-more]');
assert.equal(await page.locator('[data-missed]').count(), 0);
await page.click('[data-more]');
await page.click('[data-play]');
await page.waitForSelector('.options.letters');
assert.equal(await page.locator('[data-option]').count(), 3);
await shot(page, 'listen-2');
await page.click('[data-option="0"]');
await page.click('[data-leave]');
await until(async () => (await heard()).length === 10, 'events sent');
const events = await heard();
assert.deepEqual([events.filter((e) => e.again).length, events.filter((e) => e.read).map((e) => e.question), events.filter((e) => !e.again && !e.correct).map((e) => e.question)], [3, [`${firstTest.id}-2`], [`${firstTest.id}-1`]]);
done('missed questions repeat, and every answer is logged');

const desktop = (await app.open(DESKTOP)).page;
await desktop.goto(app.url);
await until(async () => /Nghe 7 câu/.test((await desktop.textContent('[data-listen]'))!), 'the other device carries on');
await desktop.click(`[data-test="${firstTest.id}"]`);
assert.match((await desktop.textContent('.parts'))!, /đã nghe 6, đúng 5.*Nghe lại câu sai/);
await shot(desktop, 'listen-list');
await desktop.click('[data-listen-part="2"]');
await desktop.waitForSelector('[data-play]');
await page.waitForSelector('[data-listen]');
await page.click(`[data-test="${firstTest.id}"]`);
await fits(page, 'a test with five parts');
await shot(page, 'listen-list-phone');
done('scores and the next round follow to another device');
await app.finish();
