// node scripts/coach.ts                  Every night, writes feedback on the work handed in since the last feedback.
// node scripts/coach.ts now              Writes it right away.
// node scripts/coach.ts try <model id>   Prints what a model would write, and saves nothing.
// Needs OPENROUTER_API_KEY, and COACH_EMAIL once there is more than one account.
import { setTimeout as sleep } from 'node:timers/promises';
import { openAccountLog, questionFinder, readBank, serverEvent } from '../lib/account-log.ts';
import { allWork, buildPrompt, freshWork, lastMidnight, mayTry, nextSteps, problemWith, resultLines } from '../lib/coach.ts';
import { MODELS, ask, firstGood, type Model, type Written } from '../lib/openrouter.ts';
import type { TestEntry } from '../lib/types.ts';

const PAUSE = 5 * 60e3;
interface Options { email?: string; before: number; now: number; models: Model[]; request: (model: string, prompt: { system: string; user: string }) => Promise<string>; save: boolean }

/** Null when there is nothing new; a trial then takes the newest work. The log is closed while the model thinks. */
export async function review({ email, before, now, models, request, save }: Options): Promise<Written | null> {
  const log = openAccountLog(email), { events } = log, index = readBank<TestEntry[]>('index') ?? [];
  log.close();
  const fresh = freshWork(events, index, before), work = fresh.length || save ? fresh : allWork(events, index).slice(-1);
  if (!work.length) return null;
  const prompt = buildPrompt(events, work, nextSteps(events, index, now), questionFinder(), now);
  const written = await firstGood(models, (model) => request(model, prompt), (text) => problemWith(text, work)), text = `${resultLines(work)}\n\n${written.text}`;
  if (save) {
    const open = openAccountLog(email);
    try { open.add([{ ...serverEvent('feedback'), type: 'feedback', text, attempts: work.map((w) => w.attempt), model: written.model }]); } finally { open.close(); }
  }
  return { ...written, text };
}

/** One look at the clock. Failures are kept, so that a bad night is not tried, paid for and reported without end. */
export async function night(state: { failures: number[]; last: string }, now: number, run: () => Promise<Written | null>, say: (line: string) => void) {
  if (!mayTry(state.failures, now)) return;
  try {
    const written = await run();
    if (written) say(`Saved feedback by ${written.model}.${written.failed.length ? ` Skipped: ${written.failed.join('; ')}` : ''}`);
    Object.assign(state, { failures: [], last: '' });
  } catch (error) {
    const { message } = error as Error;
    state.failures.push(now);
    if (message !== state.last) say(message);
    state.last = message;
  }
}

if (process.argv[1] === import.meta.filename) {
  const [, , command, model] = process.argv, key = process.env.OPENROUTER_API_KEY, now = Date.now();
  const options = { email: process.env.COACH_EMAIL || undefined, before: now, now, models: MODELS, request: (id: string, prompt: { system: string; user: string }) => ask(id, prompt, key!), save: true };
  if (!key) {
    console.log('No OPENROUTER_API_KEY: feedback is off.');
    if (command) process.exit(1);
    setInterval(() => {}, 2 ** 30); // stay up, or Docker would restart it again and again
  } else if (command === 'now') {
    const written = await review(options);
    console.log(written ? `${written.text}\n\n${[written.model, ...written.failed].join('\n')}` : 'Không có bài mới.');
  } else if (command === 'try' && model) {
    const written = await review({ ...options, models: [{ id: model, name: model }], save: false });
    console.log(written ? `${written.text}\n\n${model}, ${Math.round((Date.now() - now) / 1000)}s` : 'Không có bài mới.');
  } else if (!command) {
    const state = { failures: [], last: '' };
    for (;;) {
      const time = Date.now();
      await night(state, time, () => review({ ...options, before: lastMidnight(time), now: time }), (line) => console.log(line));
      await sleep(PAUSE);
    }
  } else throw new Error('use: coach.ts [now | try <model id>]');
}
