import { type LlmProvider, LlmUnavailableError } from './types';

// Ollama en local (déjà installé sur la machine). Le modèle reste chargé 30 min après chaque appel.
const ENDPOINT = 'http://127.0.0.1:11434/api/chat';

export function createOllamaLlm(model: string): LlmProvider & { warm(): Promise<void> } {
  async function chat(system: string, text: string, maxTokens: number, signal?: AbortSignal) {
    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({
          model,
          stream: false,
          keep_alive: '30m',
          options: { temperature: 0, num_predict: maxTokens },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: text },
          ],
        }),
        signal,
      });
    } catch (err) {
      if ((err as Error).name === 'TimeoutError' || (err as Error).name === 'AbortError') {
        throw new LlmUnavailableError('Modèle local trop lent', 'timeout');
      }
      throw new LlmUnavailableError('Ollama ne répond pas', 'network');
    }
    if (!res.ok) throw new LlmUnavailableError(`Ollama a répondu ${res.status}`, 'server');
    return (await res.json()) as { message?: { content: string }; prompt_eval_count?: number; eval_count?: number };
  }

  return {
    id: 'ollama',
    model,
    async warm() {
      await chat('Réponds OK.', 'OK', 1);
    },
    async complete({ system, text, maxTokens, signal }) {
      const body = await chat(system, text, maxTokens, signal);
      return {
        text: body.message?.content ?? '',
        inputTokens: body.prompt_eval_count ?? 0,
        outputTokens: body.eval_count ?? 0,
      };
    },
  };
}
