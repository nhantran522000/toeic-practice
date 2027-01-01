// A test from start to finish: settings, pausing, submitting, practice, listening, offline use and accounts.
import assert from 'node:assert/strict';
import { partsOf } from '../lib/parts.ts';
import type { AnswerEvent, Question } from '../lib/types.ts';
import { DESKTOP, PHONE, done, firstTest, fits, focusOn, groups, newTest, setUp, shot, signIn, until } from './browser.ts';

const questions = groups.filter((g) => g.part === 5).map((g) => g.questions[0]), count = questions.length, LR = partsOf('LR');
const [wrong, blank] = questions.slice(-2), other = (q: Question) => (q.answer + 1) % 4, id = (q: { n: number }) => `${firstTest.id}-${q.n}`;
const app = await setUp(), { context, page } = await app.open(PHONE);

await page.goto(app.url);
await page.waitForSelector('[data-google]');
assert.equal(await page.locator('[data-page]').count(), 0);
await fits(page, 'login');
await shot(page, 'login');
await signIn(page, app);
await page.waitForSelector('html[data-offline-ready]', { state: 'attached', timeout: 15000 });
assert.equal(await page.locator('main button').count(), 0, 'the empty dashboard has no buttons');
await focusOn(page, [5], LR);
await until(async () => (await app.events()).some((e) => e.type === 'settings' && e.LR.join() === '5'), 'settings sync');
await fits(page, 'settings');
await shot(page, 'settings');
done('signs in, and settings are saved');

await context.setOffline(true);
await page.reload();
await newTest(page, 'LR');
await page.waitForSelector('[data-clock]');
await page.click(`[data-option="${questions[0].answer}"]`);
await page.fill('section [data-note]', 'Phân vân A với C');
await page.click('[data-next]');
await page.click(`[data-flag="${id(questions[1])}"]`);
await page.click('[data-map]');
await page.waitForSelector('[role=dialog] [data-jump]');
assert.deepEqual([await page.locator('[role=dialog] [data-jump]').count(), await page.locator('[role=dialog] [data-done]').count()], [count, 1]);
await shot(page, 'map');
await page.click(`[role=dialog] [data-jump="${id(questions[0])}"]`);
await page.waitForSelector(`[data-question="${id(questions[0])}"] [data-option="${questions[0].answer}"]:checked`);
assert.equal(await page.locator('.text-good, .bg-good-soft, .bg-bad-soft').count(), 0, 'nothing tells right from wrong');
await page.click('[data-next]');
await page.waitForTimeout(800); // autosave
await page.reload();
await page.click('[data-page=practice]');
assert.match(await page.textContent('[data-choice=continue]') ?? '', new RegExp(firstTest.title));
await page.click('[data-choice=continue]');
assert.equal(await page.isDisabled('[data-choice=SW]'), true);
await page.click('[data-choice=LR]');
await page.waitForSelector(`[data-question="${id(questions[1])}"] [aria-pressed=true]`);
await page.click('[data-leave]');
await focusOn(page, [6], LR); // the paused test keeps its own part
await page.click('[data-page=practice]');
await page.click('[data-choice=continue]');
await page.click('[data-choice=LR]');
await page.waitForSelector(`[data-question="${id(questions[1])}"]`);
done('works offline, continues after a restart, and keeps the part it started with');

for (const q of questions.slice(1)) {
  if (q !== blank) await page.click(`[data-option="${q === wrong ? other(q) : q.answer}"]`);
  if (q !== questions.at(-1)) await page.click('[data-next]');
}
await page.click('[data-submit]');
assert.match(await page.textContent('[data-blanks]') ?? '', /Còn 1 câu/);
await page.click('[data-confirm]');
await page.waitForSelector('[data-score]');
assert.equal(await page.textContent('[data-score]'), `${count - 2}/${count}`);
assert.equal(await page.locator('[data-estimate]').count(), 0);
await page.click(`[data-item="${id(questions[0])}"] > summary`);
assert.match(await page.textContent(`[data-item="${id(questions[0])}"] [data-my-note]`) ?? '', /Phân vân A với C/);
await page.click(`[data-item="${id(questions[0])}"] > summary`);
const item = (q: { n: number }) => `[data-item="${id(q)}"]`;
assert.equal(await page.locator('[data-answer]').count(), 0, 'missed answers stay hidden');
await page.click(`${item(wrong)} > summary`);
await page.waitForSelector(`${item(wrong)} [data-look]`);
assert.equal(await page.locator(`${item(wrong)} [data-explain]`).count(), 0);
assert.equal(await page.locator('.bg-good-soft').count(), 0);
await shot(page, 'results-hidden');
await page.dblclick(`${item(wrong)} [data-redo]`);
await page.waitForTimeout(500);
assert.equal(await page.locator('[data-redo-result]').count(), 0, 'a double click on the button chooses nothing');
for (const width of [1024, 390, 320]) {
  await page.setViewportSize({ width, height: 740 });
  await fits(page, `trying again at ${width}px`);
  await shot(page, `redo-${width}`);
}
await page.setViewportSize(PHONE.viewport);
await page.click(`${item(wrong)} [data-redo-option="${wrong.answer}"]`);
assert.match(await page.textContent(`${item(wrong)} [data-redo-result]`) ?? '', /Thử lại: đúng/);
await page.click(`${item(blank)} > summary`);
await page.click(`${item(blank)} [data-look]`);
await page.waitForSelector(`${item(blank)} [data-explain]`);
assert.equal(await page.locator(`${item(blank)} [data-redo-result]`).count(), 0);
await page.click(`${item(blank)} > summary`);
assert.equal(await page.textContent('[data-score]'), `${count - 2}/${count}`);
assert.equal(await page.isVisible(`${item(wrong)} [data-explain] ol`), false);
const marked = `${item(wrong)} p.font-semibold mark`; // marks in the question itself
assert.equal(await page.locator(marked).count(), 0);
await page.click(`${item(wrong)} [data-explain] > summary`);
assert.equal(await page.isVisible(`${item(wrong)} [data-explain] ol`), true);
await page.waitForSelector(marked); // the marks appear in the question with the explanation
await fits(page, 'results');
await shot(page, 'results');
// A question with a guide shows its four parts; one without keeps the short explanation above.
const [full, direct] = questions, explain = async (q: Question) => {
  await page.click(`${item(q)} > summary`);
  await page.click(`${item(q)} [data-explain] > summary`);
  return await page.textContent(`${item(q)} [data-guide]`) ?? '';
};
assert.equal(await page.locator(`${item(wrong)} [data-guide]`).count(), 0);
const fullText = await explain(full);
for (const part of ['1. Loại câu', '2. Công thức từng đáp án', '3. Dấu hiệu', '4. Loại dần', 'Loại A, D:', 'Chọn B. colorful', 'Dịch câu']) assert.ok(fullText.includes(part), part);
assert.ok(!fullText.includes('*'), 'English words are set in italics');
assert.deepEqual([await page.locator(`${item(full)} [data-formulas] li`).count(), await page.locator(`${item(full)} [data-explain] ol`).count()], [4, 0]);
const directText = await explain(direct);
assert.match(directText, /Chọn luôn C\. leaves/);
assert.doesNotMatch(directText, /Loại dần|Dịch câu/);
for (const width of [1280, 390, 320]) {
  await page.setViewportSize({ width, height: 740 });
  await fits(page, `guide at ${width}px`);
  await shot(page, `guide-${width}`);
}
await page.setViewportSize(PHONE.viewport);
assert.equal((await app.events()).filter((e) => e.type === 'answer').length, 0);
await context.setOffline(false);
await until(async () => (await app.events()).filter((e) => e.type === 'answer').length === count, 'sync');
const steps = (await app.events()).flatMap((e) => (e.type === 'draft' ? e.trace ?? [] : [])).map(([, action]) => action);
assert.deepEqual([steps[0], steps.at(-1), ...(['choose', 'flag', 'note', 'leave', 'open'] as const).map((a) => steps.includes(a))], ['start', 'submit', true, true, true, true, true]);
done('grades offline, shows answers only after submitting, and syncs once online');

await page.click('[data-home]');
await page.waitForSelector('[data-choice=practise]:disabled'); // the misses are in Part 5, the focus is on Part 6
await focusOn(page, [5], LR);
await page.click('[data-page=practice]');
// The blank question is about vocabulary, so a round starts with its four words. Its answer is pinch, so that question waits for another day.
const choice = async () => await page.textContent('[data-choice=practise]') ?? '';
await page.waitForSelector('[data-choice=practise]:enabled');
assert.match(await choice(), /4 từ, 1 câu từng sai/);
await page.click('[data-choice=practise]');
const look = async (word: string, known: boolean) => {
  await page.waitForSelector(`[data-word="${word}"]`);
  assert.equal(await page.locator('[data-meaning]').count(), 0);
  await page.click('[data-show-meaning]');
  await page.click(known ? '[data-known]' : '[data-unknown]');
};
await page.waitForSelector('[data-word=pinch]');
await fits(page, 'words');
await shot(page, 'words');
await page.click('[data-show-meaning]');
assert.match(await page.textContent('[data-meaning]') ?? '', /added a pinch of salt/);
for (const width of [1024, 390, 320]) {
  await page.setViewportSize({ width, height: 740 });
  await fits(page, `a word at ${width}px`);
  await shot(page, `word-${width}`);
}
await page.setViewportSize(PHONE.viewport);
await page.click('[data-known]');
await look('glance', false);
await page.click('[data-leave-words]');
assert.match(await choice(), /2 từ, 1 câu từng sai/);
await page.click('[data-choice=practise]');
await look('speech', true);
await look('corner', true);
await page.waitForSelector('[data-question]');
assert.equal(await page.locator('[data-clock]').count(), 0);
assert.equal(await page.locator('[data-question]').count(), 1);
await page.click(`[data-question="${id(wrong)}"] [data-option="${wrong.answer}"]`);
await page.click('[data-submit]');
await page.click('[data-confirm]');
await page.waitForSelector('[data-score]');
assert.equal(await page.textContent('[data-score]'), '1/1');
await page.click('[data-home]');
assert.match(await page.textContent('[data-choice=practise]') ?? '', /Hôm nay hết câu cần luyện/);
await page.click('[data-page=dashboard]');
assert.match(await page.textContent('[data-mistakes]') ?? '', /Part 5.*2 câu/);
await page.click('[data-result]');
await page.waitForSelector('[data-score]');
assert.equal(await page.locator('[data-answer]').count(), 2, 'answers seen once stay open');
await page.click(`${item(wrong)} > summary`);
await page.waitForSelector(`${item(wrong)} [data-redo-result]`);
assert.equal(await page.locator('[data-redo]').count(), 0);
await page.click('[data-home]');
await fits(page, 'dashboard');
await shot(page, 'dashboard');
done('missed questions can be practised once a day and stay on the list');

await page.click('[data-page=practice]');
await page.click('[data-choice=exercise]');
await page.waitForSelector('[data-reveal]:disabled');
assert.equal(await page.locator('[data-option]').count(), 0, 'the options wait for a note');
await fits(page, 'exercise');
await page.fill('section [data-note]', 'hẹp');
await shot(page, 'exercise');
await page.click('[data-reveal]');
await page.click('[data-option="1"]');
await page.click('[data-submit]');
await page.click('[data-confirm]');
await page.waitForSelector('[data-score]');
assert.equal(await page.textContent('[data-score]'), '0/1');
assert.equal(await page.locator('[data-answer]').count(), 1, 'an exercise shows the answer at once');
await page.click('[data-home]');
await page.click('[data-page=practice]');
await page.waitForSelector('[data-choice=exercise]:disabled');
await shot(page, 'practice-home');
await page.click('[data-page=dashboard]');
done('an exercise shows its options after a note, and is offered once');

const { page: mac } = await app.open(DESKTOP);
await signIn(mac, app);
await focusOn(mac, [5], LR);
await newTest(mac, 'LR');
await mac.fill('label:visible [data-note]', 'note');
await fits(mac, 'Part 5 with a note');
await shot(mac, 'part-5-desktop');
await mac.click('[data-leave]');
await focusOn(mac, [1, 2, 3, 6, 7], LR);
await newTest(mac, 'LR');
await mac.click('[data-discard]');
await mac.click('[data-try-sound]');
await shot(mac, 'sound-check');
await mac.click('[data-begin]');
await mac.waitForSelector('[data-sound=playing]');
await shot(mac, 'part-1');
await mac.waitForSelector('[data-sound=done]');
await mac.click('[data-option="1"]');
await mac.click('[data-next]');
await mac.waitForSelector('[data-sound=playing]');
assert.equal(await mac.textContent('[role=radiogroup]'), 'ABC'); // Part 2 shows no text
await mac.click('[data-back]');
await mac.waitForSelector('[data-sound=done]');
await mac.click('[data-next]');
await mac.waitForSelector('[data-sound=done]'); // left while playing: it counts as heard
await mac.click('[data-next]');
await mac.waitForSelector('[data-sound=playing]');
await mac.click('[data-leave]');
await mac.click('[data-choice=continue]');
await mac.click('[data-choice=LR]');
await mac.click('[data-begin]');
await mac.waitForSelector('[data-sound=playing]'); // paused while playing: it starts again
const part7 = groups.find((g) => g.part === 7)!;
await mac.click(`aside [data-jump="${id(part7.questions[0])}"]`);
await shot(mac, 'part-7-desktop');
await mac.click('[data-map]');
assert.equal(await mac.isVisible('aside'), false);
await mac.click('[data-map]');
for (const width of [1366, 1024, 768, 390, 320]) {
  await mac.setViewportSize({ width, height: width < 700 ? 700 : 800 });
  if (width < 1024) { await mac.click('[data-tab=questions]'); assert.equal(await mac.isVisible('[data-option="0"]'), true); }
  await fits(mac, `Part 7 at ${width}px`);
  await shot(mac, `part-7-${width}`);
}
await mac.setViewportSize({ width: 1280, height: 800 });
await mac.click(`aside [data-jump="${firstTest.id}-32"]`);
await mac.click(`[data-question="${firstTest.id}-33"] [data-option="3"]`);
await mac.click('[data-submit]');
await mac.click('[data-confirm]');
await mac.waitForSelector('[data-score]');
await until(async () => (await app.events()).filter((e): e is AnswerEvent => e.type === 'answer' && e.part === 3 && e.correct).length === 1, 'listening sync');
done('listening plays by itself, once, and starts again only after a pause; no overflow at five widths');

await mac.click('[data-home]');
await newTest(mac, 'LR');
await mac.click('[data-begin]');
await mac.click('[data-leave]');
await mac.click('[data-choice=new]');
await mac.click('[data-choice=LR]');
await mac.waitForSelector('[data-confirm-new]');
await mac.click('[data-discard]');
await mac.click('[data-begin]');
await mac.click('[data-leave]');
done('a paused test is only given up after asking');

const friend = { id: 'friend', name: 'Friend', email: 'friend@example.com' };
await mac.click('[data-page=settings]');
await mac.click('[data-sign-out]');
await mac.waitForSelector('[data-page]', { state: 'detached' });
await mac.waitForSelector('[data-google]');
assert.deepEqual(await mac.evaluate(async () => [(await indexedDB.databases()).length, (await caches.keys()).filter((k) => k.startsWith('tests-')).length]), [0, 0]);
await signIn(mac, app, friend);
await mac.waitForSelector('[data-mistakes]');
assert.match(await mac.textContent('[data-mistakes]') ?? '', /Không còn câu sai/);
await mac.click('[data-page=practice]');
assert.equal(await mac.isDisabled('[data-choice=continue]'), true);
done('signing out clears the device; a friend signs in and starts empty');

// Coming back from Google leaves a session and nothing else; the device may still hold another account.
const { context: tabletContext, page: tablet } = await app.open(PHONE);
await signIn(tablet, app);
await tablet.waitForSelector('[data-result]');
await app.session(tabletContext, friend);
await tablet.reload();
await until(async () => /Không còn câu sai/.test(await tablet.textContent('[data-mistakes]').catch(() => '') ?? ''), 'the switch to the other account');
assert.equal(await tablet.locator('[data-result]').count(), 0);
done('a session from elsewhere signs the device in, and never mixes two accounts');

const before = (await app.events()).length;
await app.post('auth/revoke-other-sessions', {});
await page.click('[data-page=practice]');
await newTest(page, 'LR');
await page.click('[data-option="0"]');
await page.waitForTimeout(2500); // the server refuses this sync
await page.click('[data-leave]');
await page.waitForSelector('[data-google]');
await signIn(page, app);
await until(async () => (await app.events()).length > before, 'sync after signing in again');
await page.click('[data-page=practice]');
assert.equal(await page.isDisabled('[data-choice=continue]'), false);
done('when the session ends during a test, the work waits for the next sign-in');
await app.finish();
