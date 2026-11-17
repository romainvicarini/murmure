import { type LlmProvider, LlmUnavailableError } from './types';

// API chat de Groq (format compatible OpenAI), appelée directement par fetch.
const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

export function createGroqLlm(getKey: () => string | undefined, model: string): LlmProvider {
  return {
    id: 'groq',
    model,
    async complete({ system, text, maxTokens, signal }) {
      const key = getKey();
      if (!key) throw new LlmUnavailableError('Pas de clé Groq', 'auth');
      let res: Response;
      try {
        res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: maxTokens,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: text },
            ],
          }),
          signal,
        });
      } catch (err) {
        if ((err as Error).name === 'TimeoutError' || (err as Error).name === 'AbortError') {
          throw new LlmUnavailableError('Groq trop lent', 'timeout');
        }
        throw new LlmUnavailableError('Groq injoignable', 'network');
      }
      if (res.status === 429) throw new LlmUnavailableError('Quota Groq atteint', 'quota');
      if (res.status === 401 || res.status === 403) throw new LlmUnavailableError('Clé Groq refusée', 'auth');
      if (!res.ok) throw new LlmUnavailableError(`Groq a répondu ${res.status}`, 'server');
      const body = (await res.json()) as {
        choices: { message: { content: string } }[];
        usage?: { prompt_tokens: number; completion_tokens: number };
      };
      return {
        text: body.choices[0]?.message.content ?? '',
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0,
      };
    },
  };
}
