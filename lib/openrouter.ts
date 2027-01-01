// Asks language models through OpenRouter. Server only.
import { tidy } from './coach.ts';

export interface Model { id: string; name: string }
export interface Written { text: string; model: string; failed: string[] }
/** In the order they are tried. */
export const MODELS: Model[] = [
  { id: 'anthropic/claude-sonnet-5.6', name: 'Claude Sonnet 5.6' },
  { id: 'particle-ai/particle-1:free', name: 'Particle 1' },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'Nemotron 3 Ultra' },
  { id: 'z-ai/glm-5.3:free', name: 'GLM 5.3' },
];
const URL = 'https://openrouter.ai/api/v1/chat/completions', TIMEOUT = 180_000;
const MAX_TOKENS = 8000; // the reasoning of a model counts too

interface Failure { code?: number; message?: string }
interface Reply { error?: Failure; choices?: { message?: { content?: string | null }; finish_reason?: string; error?: Failure }[] }
/** A provider that fails halfway still answers with status 200, so the body is checked as well. */
export async function ask(model: string, prompt: { system: string; user: string }, key: string, send: typeof fetch = fetch): Promise<string> {
  const res = await send(URL, {
    method: 'POST', signal: AbortSignal.timeout(TIMEOUT), headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: MAX_TOKENS, messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }] }),
  });
  const body: Reply = await res.json().catch(() => ({})), choice = body.choices?.[0], error = body.error ?? choice?.error;
  if (!res.ok || error) throw new Error(`${error?.code ?? res.status} ${error?.message ?? ''}`.trim());
  if (choice?.finish_reason !== 'stop') throw new Error(`stopped early: ${choice?.finish_reason ?? 'no reply'}`);
  if (!choice.message?.content) throw new Error('empty');
  return choice.message.content;
}

/** The first reply that passes the check. `failed`: why the models before it were skipped. */
export async function firstGood(models: Model[], request: (model: string) => Promise<string>, check: (text: string) => string | null): Promise<Written> {
  const reasons: string[] = [];
  for (const { id, name } of models) {
    try {
      const text = tidy(await request(id)), problem = check(text);
      if (!problem) return { text, model: name, failed: reasons };
      reasons.push(`${name}: ${problem}`);
    } catch (error) { reasons.push(`${name}: ${(error as Error).message}`); }
  }
  throw new Error(reasons.join('\n'));
}
