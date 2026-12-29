// Step-by-step mode in every part: the first question is answered wrong at each step, the rest right.
import assert from 'node:assert/strict';
import { cluesFor, expectedColors, kindOf, kindsFor } from '../lib/grading.ts';
import type { AnswerEvent, Part } from '../lib/types.ts';
import { type Device, DESKTOP, PHONE, done, fits, groups, setUp, shot, startPart, until } from './browser.ts';

const LIMIT = 5, app = await setUp();

async function walk(part: Part, device: Device) {
  const { page } = await app.open(device), check = (what: string) => fits(page, `Part ${part} ${what}`);
  const all = groups.filter((g) => g.part === part).flatMap((g) => g.questions.map((q) => [g, q] as const)), queue = all.slice(0, LIMIT);
  await page.goto(app.url);
  await startPart(page, part, 'steps');
  for (const [i, [group, q]] of queue.entries()) {
    const wrong = i === 0, expected = kindOf(q.kind, part), { clues } = cluesFor(group, q);
    await page.waitForSelector('[data-kind]');
    if (part === 5) assert.ok(!(await page.textContent('#app'))!.includes(q.text.slice(0, 20)), 'the sentence is hidden while naming the kind');
    assert.equal(await page.isDisabled('[data-next]'), true);
    await page.click(`[data-kind="${wrong ? kindsFor(part).find((k) => k !== expected) : expected}"]`);
    await check('kind');
    await page.click('[data-next]');

    if (await page.locator('.pens').count()) {
      const colors = [...expectedColors(q)], painted = wrong ? colors.slice(0, 1) : colors;
      for (const [unit, color] of painted) { await page.click(`[data-pen="${color}"]`); await page.click(`[data-unit="${unit}"]`); }
      assert.match(await page.textContent('#progress') ?? '', new RegExp(`còn ${colors.length - painted.length} từ`));
      await page.click('[data-next]');
      if (wrong) await shot(page, `steps-${part}-color`);
      await check('color');
      await page.click('[data-next]');
    }

    const missable = wrong && !clues.some((c) => c.places.flat().includes(0));
    if (missable) await page.click('[data-unit="0"]');
    else for (const c of clues) await page.click(`[data-unit="${c.places[0][0]}"]`);
    await page.click('[data-next]');
    await page.waitForSelector(missable ? '.notice.bad' : '.notice.good');
    assert.ok(await page.locator('.unit.clue').count());
    if (wrong) await shot(page, `steps-${part}-clue`);
    await check('clue');
    await page.click('[data-next]');

    const others = [0, 1, 2, 3].filter((o) => o !== q.answer);
    if (wrong) {
      assert.equal(await page.isVisible('.options small'), false, 'meanings are hidden at first');
      await page.click('[data-meaning]');
      await page.click(`[data-drop="${q.answer}"]`);
      await shot(page, `steps-${part}-choose`);
      await check('choose');
      await page.click(`[data-option="${others[0]}"]`);
    } else for (const o of others) await page.click(`[data-drop="${o}"]`);
    await page.waitForSelector('.recap');
    assert.equal(await page.locator(`.notice.${wrong ? 'bad' : 'good'}`).count(), 1);
    if (wrong) await shot(page, `steps-${part}-review`);
    await check('review');

    if (i === 0 && queue.length > 1) {
      await page.click('[data-leave]');
      await page.click('[data-draft]');
      await page.waitForSelector('.topbar');
      assert.match(await page.textContent('.topbar') ?? '', /Câu 2\//);
    } else await page.click(i === queue.length - 1 ? '[data-finish]' : '[data-next]');
  }
  await page.waitForSelector('.score');
  assert.equal(await page.textContent('.score'), `${queue.length - 1}/${queue.length}`);
  assert.match(await page.textContent('.page') ?? '', /Vì sao sai/);
  await check('results');
  const stored = async () => (await app.events()).filter((e): e is AnswerEvent => e.type === 'answer' && e.mode === 'steps' && e.part === part);
  await until(async () => (await stored()).length === queue.length, 'sync');
  const steps = (await stored()).find((e) => !e.correct)!.steps!;
  assert.deepEqual([steps.kind!.correct, steps.eliminate.wrong, steps.meaning], [false, true, true]);
  done(`Part ${part}: every step is graded, resumable and recorded`);
}

/** The easiest mode: every hint but the answer. The first question is answered wrong, then the run is resumed. */
async function walkEasy(part: Part, device: Device) {
  const { page } = await app.open(device), queue = groups.filter((g) => g.part === part).flatMap((g) => g.questions).slice(0, LIMIT);
  await page.goto(app.url);
  await startPart(page, part, 'easy');
  for (const [i, q] of queue.entries()) {
    await page.waitForSelector(`[data-question="${q.n}"]`);
    assert.equal(await page.locator('.options small').count(), 4);
    assert.equal(await page.locator('.options .dropped').count(), 2);
    assert.equal(await page.isDisabled(`[data-option="${q.answer}"]`), false);
    assert.ok(!(await page.textContent('#app'))!.includes(q.explanation), 'the answer is not shown yet');
    await fits(page, `easy ${part}`);
    if (!i) await shot(page, `easy-${part}`);
    const left = (await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-option]:not(.dropped)')].map((b) => Number(b.dataset.option))));
    await page.click(`[data-option="${i ? q.answer : left.find((o) => o !== q.answer)}"]`);
    await page.waitForSelector(i ? '.notice.good' : '.notice.bad');
    if (!i) await shot(page, `easy-${part}-solution`);
    if (!i && queue.length > 1) { await page.click('[data-leave]'); await page.click('[data-draft]'); } else await page.click(i === queue.length - 1 ? '[data-finish]' : '[data-next]');
  }
  await page.waitForSelector('.score');
  assert.equal(await page.textContent('.score'), `${queue.length - 1}/${queue.length}`);
  done(`Part ${part}: the easiest mode shows every hint but the answer`);
}
await Promise.all([walk(5, PHONE), walk(6, DESKTOP), walk(7, PHONE), walkEasy(5, PHONE), walkEasy(6, DESKTOP), walkEasy(7, PHONE)]);
await app.finish();
