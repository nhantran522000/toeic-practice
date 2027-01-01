import assert from 'node:assert/strict';
import test from 'node:test';
import { MODELS, ask, firstGood } from '../lib/openrouter.ts';

const prompt = { system: 'Vai trò', user: 'Dữ liệu' };
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
const choice = (content: unknown, finish_reason = 'stop', extra = {}) => ({ choices: [{ message: { role: 'assistant', content }, finish_reason, ...extra }] });

test('sends the prompt and returns the reply', async () => {
  const calls: [string, RequestInit][] = [];
  const send = (async (url: string, init: RequestInit) => { calls.push([url, init]); return new Response(JSON.stringify(choice('Xin chào'))); }) as typeof fetch;
  assert.equal(await ask('maker/model', prompt, 'k', send), 'Xin chào');
  const [[url, init]] = calls;
  assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(init.method, 'POST');
  assert.equal(new Headers(init.headers).get('authorization'), 'Bearer k');
  assert.deepEqual(JSON.parse(String(init.body)), { model: 'maker/model', max_tokens: 8000, messages: [{ role: 'system', content: 'Vai trò' }, { role: 'user', content: 'Dữ liệu' }] });
});

test('refuses replies that are errors, empty or cut off', async () => {
  const bad = [
    reply({ error: { code: 429, message: 'slow down' } }, 429), reply({ error: { code: 502, message: 'provider' } }), reply(choice('')), reply(choice(null)), reply({}),
    reply(choice('Một nửa', 'length')), reply(choice('Một nửa', 'error', { error: { code: 502, message: 'gone' } })), async () => new Response('<html>', { status: 502 }),
  ];
  for (const send of bad) await assert.rejects(ask('maker/model', prompt, 'secret-key', send as typeof fetch), (e: Error) => !e.message.includes('secret-key'));
  await assert.rejects(ask('maker/model', prompt, 'k', bad[0] as typeof fetch), /429.*slow down/);
});

test('moves on to the next model', async () => {
  const asked: string[] = [], models = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }));
  const request = async (id: string) => { asked.push(id); if (id === 'a') throw new Error('down'); return id === 'b' ? 'kém' : ' **Tốt** '; };
  assert.deepEqual(await firstGood(models, request, (text) => (text === 'Tốt' ? null : 'refused')), { text: 'Tốt', model: 'C', failed: ['A: down', 'B: refused'] });
  assert.deepEqual(asked, ['a', 'b', 'c']);
});

test('reports every reason when all fail', async () => {
  const request = async (id: string) => { if (id === 'a') throw new Error('down'); return 'kém'; };
  await assert.rejects(firstGood([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], request, () => 'too long'), { message: 'A: down\nB: too long' });
});

test('one paid model, then free ones', () => {
  assert.deepEqual(MODELS.map((m) => m.id.endsWith(':free')), [false, true, true, true]);
});
