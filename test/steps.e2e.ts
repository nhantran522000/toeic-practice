// Step-by-step mode in every part: the first question is answered wrong at each step, the rest right.
import assert from 'node:assert/strict';
import { cluesFor, expectedColors, kindOf, kindsFor } from '../lib/grading.ts';
import { guideFor } from '../lib/easy.ts';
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
      assert.match(await page.textContent('.topbar') ?? '', /làm 1\//);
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

/** The easiest mode: question 1 follows the guide to the end, question 2 leaves it after the clue and is answered wrong, the rest use no help. */
async function walkEasy(part: Part, device: Device) {
  const { page } = await app.open(device), queue = groups.filter((g) => g.part === part).flatMap((g) => g.questions).slice(0, LIMIT);
  await page.goto(app.url);
  await startPart(page, part, 'easy');
  for (const [i, q] of queue.entries()) {
    await page.waitForSelector(`[data-question="${q.n}"]`);
    assert.equal(await page.locator('.options small, .options .dropped, mark, .notes').count(), 0, 'starts like the real test');
    const { steps } = guideFor(q, part);
    for (const [n, step] of steps.entries()) {
      if (n >= 2 - i) break; // both steps, one step, then no help
      await page.click('[data-guide]');
      await page.waitForSelector(`.notes section:nth-of-type(${n + 1})`);
      const text = (await page.textContent(`.notes section:nth-of-type(${n + 1})`))!;
      for (const line of [step.title, step.formula ?? '', ...step.lines, step.tip ?? '']) assert.ok(text.includes(line), line);
      assert.equal(await page.locator('.options .dropped').count(), n ? 3 : 0);
      await page.waitForTimeout(500); // the scroll has settled
      assert.ok(await page.evaluate(() => { const r = [...document.querySelectorAll('.notes section')].at(-1)!.getBoundingClientRect(); return r.top >= 0 && r.bottom <= document.querySelector('.bottombar')!.getBoundingClientRect().top; }), `note in view: ${step.title}`);
      await fits(page, `easy ${part}, ${step.title}`);
      await shot(page, `easy-${part}-${n}`);
    }
    if (i === 0) await page.click('[data-guide]');
    else await page.click(`[data-option="${i === 1 ? (q.answer + 1) % q.options.length : q.answer}"]`);
    await page.waitForSelector(i === 1 ? '.notice.bad' : '.notice.good');
    assert.equal(await page.locator('.solution ol').count(), i ? 1 : 0, 'the steps are not repeated after the guide');
    if (!i && queue.length > 1) { await page.click('[data-leave]'); await page.click('[data-draft]'); } else await page.click(i === queue.length - 1 ? '[data-finish]' : '[data-next]');
  }
  await page.waitForSelector('.score');
  assert.equal(await page.textContent('.score'), `${Math.max(0, queue.length - 2)}/${queue.length}`, 'a shown answer is not a point');
  const saved = async () => (await app.events()).flatMap((e) => (e.type === 'answer' && e.mode === 'easy' && e.part === part ? [[e.hints, e.correct]] : []));
  await until(async () => (await saved()).length === queue.length, 'easy sync');
  assert.deepEqual(await saved(), queue.map((_, i) => [[2, true], [1, false]][i] ?? [0, true]));
  done(`Part ${part}: the guide shows the clue, crosses out the wrong options, and can be left early`);
}
/** A flagged question is skipped until the others are done; the drawer opens any question, also an answered one. */
async function walkMap() {
  const own = await setUp(), { page } = await own.open(PHONE), [a, b, ...rest] = groups.filter((g) => g.part === 5).flatMap((g) => g.questions);
  const at = (n: number) => page.waitForSelector(`[data-question="${n}"]`), answer = async (option: number) => { await page.click(`[data-option="${option}"]`); await page.waitForSelector('.notice'); };
  await page.goto(own.url);
  await startPart(page, 5, 'easy');
  await at(a.n);
  await page.click(`[data-flag="${a.n}"]`);
  await at(b.n);
  await page.waitForTimeout(300);
  await page.reload();
  await page.click('[data-draft]');
  await at(b.n);
  await answer((b.answer + 1) % 4);
  await page.click('[data-next]');
  await at(rest[0].n);
  await page.click('[data-map]');
  await shot(page, 'drawer-easy');
  await page.click(`[data-jump="${b.n}"]`);
  await page.waitForSelector('.notice.bad');
  assert.equal(await page.locator('[data-option]').count(), 0, 'an answer cannot be changed');
  await page.click('[data-next]');
  for (const q of [...rest, a]) { await at(q.n); await answer(q.answer); if (q !== a) await page.click('[data-next]'); }
  await page.click('[data-finish]');
  await page.waitForSelector('.score');
  assert.equal(await page.textContent('.score'), `${rest.length + 1}/${rest.length + 2}`);
  await own.finish();
  done('a flagged question comes back last, and the drawer reopens an answered one');
}
await Promise.all([walkMap(), walk(5, PHONE), walk(6, DESKTOP), walk(7, PHONE), walkEasy(5, PHONE), walkEasy(6, DESKTOP), walkEasy(7, PHONE)]);
await app.finish();
