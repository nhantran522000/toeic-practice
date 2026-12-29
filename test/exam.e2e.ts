// Mock exam, offline use, spaced review and sync between two devices.
import assert from 'node:assert/strict';
import type { Question } from '../lib/types.ts';
import { extraTest } from '../lib/extra-questions.ts';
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
const second = questions[1].n, first5 = questions[0].n;
assert.equal(await phone.getAttribute('.level', 'data-level'), String(questions[1].difficulty));
await phone.click(`[data-flag="${second}"]`);
await phone.click('[data-map]');
await fits(phone, 'question drawer');
await shot(phone, 'drawer');
assert.equal(await phone.locator('.drawer [data-jump]').count(), count);
assert.equal(await phone.locator('.drawer .done').count(), 1);
assert.equal(await phone.locator(`.drawer [data-jump="${second}"] .flag`).count(), 1);
await phone.click(`[data-jump="${first5}"]`);
assert.equal(await phone.locator('.drawer').count(), 0);
await phone.waitForSelector(`[data-question="${first5}"] .picked`);
await phone.click('[data-next]');
await phone.waitForTimeout(300); // let the draft reach IndexedDB before closing
await phone.reload();
await phone.click('[data-draft]');
await phone.waitForSelector('.topbar');
assert.match(await phone.textContent('.topbar') ?? '', new RegExp(`Câu ${questions[1].n} chọn 1/${count}`));
assert.equal(await phone.getAttribute(`[data-flag="${second}"]`, 'aria-pressed'), 'true');
done('works offline, resumes after a restart, and keeps flags; the drawer jumps to a question');

for (const q of questions.slice(1)) {
  if (q !== blank) await phone.click(`[data-option="${q === wrong ? other(q) : q.answer}"]`);
  await phone.click('[data-next]');
}
assert.match(await phone.textContent('.page') ?? '', /Còn 1 câu/);
assert.match(await phone.textContent('.page') ?? '', /làm sau 1 câu/);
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
await mac.waitForSelector('[data-practise]', { state: 'attached' });
assert.equal(await mac.textContent('[data-practise] .count'), '4'); // two missed kinds, two fresh questions each
assert.match(await mac.textContent('.scores') ?? '', new RegExp(`${count - 2}/${count}`));
await shot(mac, 'desktop');
const bank = [...groups, ...extraTest.groups].flatMap((g) => g.questions);
const openMore = () => mac.click('.more > summary');
const practise = async (answerRight = true) => {
  const asked: number[] = [];
  await openMore();
  await mac.click('[data-practise]');
  for (;;) {
    await mac.waitForSelector('[data-question], .page');
    if (!(await mac.locator('[data-question]').count())) break;
    const n = Number(await mac.getAttribute('[data-question]', 'data-question')), q = bank.find((x) => x.n === n)!;
    asked.push(n);
    await mac.click(`[data-option="${answerRight ? q.answer : other(q)}"]`);
    await mac.waitForSelector('.notice');
    if (asked.length === 1) await shot(mac, 'similar');
    await mac.click('[data-next]');
    if (!answerRight) break;
  }
  await mac.click(answerRight ? '.btn' : '[data-leave]');
  return asked;
};
for (const wait of [0, 3, 7]) {
  if (wait) { await macContext.clock.fastForward(wait * DAY); await mac.reload(); await mac.waitForSelector('[data-find]', { state: 'attached' }); }
  // The sample has a single question of one kind, so its rounds take two sessions.
  while (await mac.locator('[data-practise]').count()) assert.ok((await practise()).length);
}
await until(async () => (await app.events()).filter((e) => e.type === 'answer' && e.mode === 'similar').length >= 12, 'practice sync');
const practised = (await app.events()).filter((e) => e.type === 'answer' && e.mode === 'similar');
assert.ok(practised.some((e) => e.type === 'answer' && e.question.startsWith('extra-')), 'fresh questions are used');
assert.ok(!(await mac.textContent('.page') ?? '').includes('dạng đang chờ'));
done('a second device sees the same score, and three timely rounds of fresh questions master a kind');

await openMore();
await mac.click('[data-find]');
await mac.waitForSelector('.sentences .unit');
await mac.click('.lookup');
await mac.click('.sentences [data-unit="1"]');
await mac.waitForSelector('.sheet');
assert.equal(await mac.locator('.unit.clue').count(), 0); // the armed tap looks up a word instead of choosing the sentence
await mac.click('[data-close]');
const tapped = groups.find((g) => g.part === 7)!;
for (const [i] of tapped.questions.entries()) {
  await mac.click('.sentences [data-unit="1"]');
  await mac.click('[data-next]');
  await mac.waitForSelector('.solution');
  if (!i) await shot(mac, 'find');
  await mac.click('[data-next]');
}
assert.match(await mac.textContent('h1') ?? '', /Tìm đúng \d\/2 chỗ/);
await mac.click('.btn');
assert.match(await mac.textContent('[data-find]') ?? '', /đã làm 1 bài/);
done('the evidence search grades tapped sentences and shows the solution');

await openMore();
await mac.click('[data-words]');
for (let first = true; ; first = false) {
  await mac.waitForSelector('[data-word], .page');
  if (!(await mac.locator('[data-word]').count())) break;
  assert.equal(await mac.locator('.meanings').count(), 0);
  await mac.click('[data-show]');
  await mac.waitForSelector('.meanings');
  if (first) await shot(mac, 'warm-up');
  await mac.click(first ? '[data-forgotten]' : '[data-known]');
}
assert.match(await mac.textContent('h1') ?? '', /Xong \d+ từ/);
await mac.click('.btn');
await until(async () => (await app.events()).some((e) => e.type === 'lookup'), 'lookup sync');
await until(async () => { const cards = (await app.events()).filter((e) => e.type === 'word'); return cards.length > 1 && cards.filter((e) => e.type === 'word' && !e.known).length === 1; }, 'warm-up sync');
done('a word can be looked up, and the warm-up repeats forgotten words');

await mac.click('[data-game="match"]');
await mac.waitForSelector('.pairs');
const words: string[] = await mac.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-side="word"]')].map((b) => b.dataset.pair!));
await mac.click(`[data-side="word"][data-pair="${words[0]}"]`);
await mac.click(`[data-side="meaning"][data-pair="${words[1]}"]`);
assert.match(await mac.textContent('.game-hint') ?? '', /Chưa khớp/);
for (const w of words) { await mac.click(`[data-side="meaning"][data-pair="${w}"]`); await mac.click(`[data-side="word"][data-pair="${w}"]`); }
await mac.click('[data-next]');
await mac.waitForSelector('.finished');
await shot(mac, 'game-finished');
await mac.click('[data-rest]');
await mac.click('[data-game="duel"]');
let first = 0;
for (let turn = 0; ; turn++) {
  await mac.waitForSelector('[data-question], .finished');
  if (await mac.locator('.finished').count()) break;
  const n = Number(await mac.getAttribute('[data-question]', 'data-question')), q = bank.find((x) => x.n === n)!;
  if (!turn) {
    first = n;
    assert.equal(await mac.locator('[data-option]').count(), 2);
    await mac.click(`[data-option]:not([data-option="${q.answer}"])`);
    assert.match(await mac.textContent('.game-hint') ?? '', /Gợi ý/);
  } else if (turn === 5) assert.equal(n, first); // the missed one comes back once
  await mac.click(`[data-option="${q.answer}"]`);
  await mac.dblclick('[data-next]'); // a double tap must not skip a question or count the round twice
  await mac.waitForSelector('.options .right', { state: 'detached' });
}
await mac.click('[data-rest]');
await until(async () => (await app.events()).filter((e) => e.type === 'round').length === 2, 'game sync');
assert.deepEqual((await app.events()).flatMap((e) => (e.type === 'play' ? e.firstTry : [])).filter((x) => !x).length, 2);
done('both games give hints, repeat a missed question, and uncover pieces');

await startPart(mac, 7, 'exam');
const last7 = tapped.questions.at(-1)!.n;
await mac.click('[data-map]');
await shot(mac, 'drawer-desktop');
await mac.click(`[data-jump="${last7}"]`);
await mac.waitForSelector(`[data-question="${last7}"]`);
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
