// Mock exam, offline use, spaced review and sync between two devices.
import assert from 'node:assert/strict';
import type { Question } from '../lib/types.ts';
import { DESKTOP, PHONE, done, firstTest, fits, groups, setUp, shot, startPart, until } from './browser.ts';

const questions = groups.filter((g) => g.part === 5).map((g) => g.questions[0]), count = questions.length;
const [wrong, blank] = questions.slice(-2), DAY = 864e5, other = (q: Question) => (q.answer + 1) % 4;
const app = await setUp();

const { context: phoneContext, page: phone } = await app.open(PHONE);
await phone.goto(app.url);
await phone.waitForSelector('html[data-offline-ready]', { state: 'attached', timeout: 15000 });
await fits(phone, 'home');
await shot(phone, 'home');

await phoneContext.setOffline(true);
await phone.reload();
await startPart(phone, 5, 'exam');
await phone.click(`[data-option="${questions[0].answer}"]`);
await phone.click('[data-next]');
assert.equal(await phone.locator('.right, .wrong').count(), 0);
await fits(phone, 'exam');
await phone.waitForTimeout(300); // let the draft reach IndexedDB before closing
await phone.reload();
await phone.click('[data-draft]');
await phone.waitForSelector('.topbar');
assert.match(await phone.textContent('.topbar') ?? '', new RegExp(`Câu ${questions[1].n} chọn 1/${count}`));
done('works offline and resumes after a restart');

for (const q of questions.slice(1)) {
  if (q !== blank) await phone.click(`[data-option="${q === wrong ? other(q) : q.answer}"]`);
  await phone.click('[data-next]');
}
assert.match(await phone.textContent('.page') ?? '', /Còn 1 câu/);
await fits(phone, 'overview');
await phone.click('[data-submit]');
await phone.waitForSelector('.score');
assert.equal(await phone.textContent('.score'), `${count - 2}/${count}`);
await phone.click(`[data-item="${wrong.n}"] summary`);
await phone.waitForSelector(`[data-item="${wrong.n}"] .solution`);
await fits(phone, 'results');
await shot(phone, 'results');
assert.equal((await app.events()).length, 0);
await phoneContext.setOffline(false);
await until(async () => (await app.events()).filter((e) => e.type === 'answer').length === count, 'sync');
done('grades offline, counts blanks as wrong, and syncs once online');

const retry = async (option: number) => {
  await phone.click('[data-kind]');
  await phone.click('[data-next]');
  if (await phone.locator('.pens').count()) await phone.click('[data-skip]');
  await phone.click('[data-next]');
  await phone.click('[data-next]');
  await phone.click(`[data-option="${option}"]`);
  await phone.waitForSelector('.recap');
  await phone.click('[data-next]');
};
await phone.click('[data-retry]');
await retry(wrong.answer);
await retry(other(blank));
await retry(blank.answer);
await phone.waitForSelector('h1');
assert.match(await phone.textContent('h1') ?? '', /Xong 2 câu/);
done('a missed retry comes back at the end of the session');

const { context: macContext, page: mac } = await app.open(DESKTOP);
await macContext.clock.install({ time: Date.now() + DAY });
await mac.goto(app.url);
await mac.waitForSelector('[data-review]');
assert.equal(await mac.textContent('[data-review] .count'), '2');
assert.match(await mac.textContent('.scores') ?? '', new RegExp(`${count - 2}/${count}`));
await shot(mac, 'desktop');
for (const [wait, expected] of [[0, /1\/3/], [3, /2\/3/], [7, /đã thạo/]] as const) {
  if (wait) { await macContext.clock.fastForward(wait * DAY); await mac.reload(); }
  await mac.click('[data-review]');
  for (let i = 0; i < 2; i++) {
    const n = Number((await mac.textContent('.prompt b'))!.match(/\d+/)![0]);
    await mac.click(`[data-option="${questions.find((q) => q.n === n)!.answer}"]`);
    await mac.waitForSelector('.notice');
    assert.match(await mac.textContent('.notice') ?? '', expected);
    await mac.click('[data-next]');
  }
  await mac.click('.btn');
}
assert.equal(await mac.locator('[data-review]').count(), 0);
done('a second device sees the same score, and three timely reviews master a question');

await startPart(mac, 7, 'exam');
await mac.click('[data-option="0"]');
await mac.click('[data-leave]');
await until(async () => (await app.events()).some((e) => e.type === 'draft' && e.part === 7 && Object.keys(e.answers).length), 'draft sync');
await phone.reload();
await phone.locator('[data-draft]', { hasText: 'Part 7' }).click();
await phone.waitForSelector('.passage');
await fits(phone, 'Part 7');
await phone.click('[data-leave]');
done(`a draft started on one device continues on the other (${firstTest.id})`);

const before = (await app.events()).length;
await app.stop();
await app.start('rebuilt');
await phone.reload();
await until(async () => (await app.events()).length >= before, 'full resend');
done('a rebuilt server receives the whole log again');
await app.finish();
