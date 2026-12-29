// Step-by-step mode in every part: the first question is answered wrong at each step, the rest right.
import assert from 'node:assert/strict';
import { cluesFor, expectedColors, kindOf, kindsFor } from '../lib/grading.ts';
import { guideSteps } from '../lib/easy.ts';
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

/**
 * The easiest mode: question 1 follows the detailed guide to the end and is answered wrong, question 2
 * skips the guide after one step, question 3 gives up after the questions-only guide, the rest use no help.
 */
async function walkEasy(part: Part, device: Device) {
  const { page } = await app.open(device), queue = groups.filter((g) => g.part === part).flatMap((g) => g.questions.map((q) => ({ q, g }))).slice(0, LIMIT);
  const expected = queue.map((_, i) => [[5, 0], [1, 0], [4, 2]][i] ?? [0, undefined]);
  await page.goto(app.url);
  await startPart(page, part, 'easy');
  for (const [i, { q }] of queue.entries()) {
    await page.waitForSelector(`[data-question="${q.n}"]`);
    assert.equal(await page.locator('.options small, .options .dropped, mark, .driver-popover').count(), 0, 'starts like the real test');
    const guide = guideSteps(q, part, i === 2 ? 2 : 0), text = async () => (await page.textContent('.driver-popover'))!;
    const at = (n: number) => page.waitForSelector(`.driver-popover:has-text("${n + 1}/${guide.length}")`);
    if (i === 2) await page.click('[data-level="2"]');
    if (i < 3) { await page.click('[data-guide]'); await at(0); }
    if (i === 0 || i === 2) for (const [n, step] of guide.entries()) {
      if (n) { await page.click('.driver-popover-next-btn'); await at(n); }
      assert.ok((await text()).includes(step.lines[0]), `${step.title}: ${step.lines[0]}`);
      assert.equal(await page.locator('.driver-active-element').count(), 1, 'points at something');
      assert.equal(await page.locator('.options small').count(), step.clues ? 4 : 0);
      assert.equal(await page.locator('.options .dropped').count(), step.dropped.length);
      assert.ok(!(await page.textContent('body'))!.includes(q.explanation), 'the answer is not shown yet');
      await page.waitForTimeout(500); // the popover has settled
      assert.ok(await page.evaluate(() => { const r = document.querySelector('.driver-popover')!.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }), `popover on screen: ${step.title}`);
      await fits(page, `easy ${part}, ${step.title}`);
      if (!i) await shot(page, `easy-${part}-${n}`);
    }
    if (i === 1) { await page.click('.driver-popover-close-btn'); await page.waitForSelector('.driver-popover', { state: 'detached' }); }
    if (i === 2) await page.click('.driver-popover-next-btn');
    else { // on the last step of the guide the options can be tapped directly
      const left = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-option]:not(.dropped)')].map((b) => Number(b.dataset.option)));
      await page.click(`[data-option="${i ? q.answer : left.find((o) => o !== q.answer)}"]`);
    }
    await page.waitForSelector(i && i !== 2 ? '.notice.good' : '.notice.bad');
    assert.equal(await page.locator('.driver-popover, .driver-overlay').count(), 0, 'the guide is gone');
    if (!i && queue.length > 1) { await page.click('[data-leave]'); await page.click('[data-draft]'); } else await page.click(i === queue.length - 1 ? '[data-finish]' : '[data-next]');
  }
  await page.waitForSelector('.score');
  assert.equal(await page.textContent('.score'), `${queue.filter((_, i) => i && i !== 2).length}/${queue.length}`);
  const saved = async () => (await app.events()).flatMap((e) => (e.type === 'answer' && e.mode === 'easy' && e.part === part ? [[e.hints, e.level]] : []));
  await until(async () => (await saved()).length === queue.length, 'easy sync');
  assert.deepEqual(await saved(), expected);
  done(`Part ${part}: the guide points at each step, can be skipped, and has levels`);
}
await Promise.all([walk(5, PHONE), walk(6, DESKTOP), walk(7, PHONE), walkEasy(5, PHONE), walkEasy(6, DESKTOP), walkEasy(7, PHONE)]);
await app.finish();
