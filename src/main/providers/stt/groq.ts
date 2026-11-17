import { normalizeLanguage, type SttProvider, type SttResult, SttUnavailableError } from './types';

const ENDPOINT = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MIN_BILLED_SEC = 10; // Groq facture au minimum 10 s par requête

export function createGroqStt(getKey: () => string | undefined, model: string): SttProvider {
  async function call(wav: Buffer, language: 'fr' | 'en' | null, vocabulary: string[], signal?: AbortSignal) {
    const key = getKey();
    if (!key) throw new SttUnavailableError('Pas de clé Groq', 'auth');

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'dictee.wav');
    form.append('model', model);
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    if (language) form.append('language', language);
    if (vocabulary.length) form.append('prompt', vocabulary.join(', '));

    let res: Response;
    try {
      res = await fetch(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal });
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      throw new SttUnavailableError('Groq injoignable', 'network');
    }
    if (res.status === 429) throw new SttUnavailableError('Quota Groq atteint', 'quota');
    if (res.status === 401 || res.status === 403) throw new SttUnavailableError('Clé Groq refusée', 'auth');
    if (!res.ok) throw new SttUnavailableError(`Groq a répondu ${res.status}`, 'server');
    return (await res.json()) as { text: string; language?: string; duration?: number };
  }

  return {
    id: 'groq',
    async transcribe(wav, { language, vocabulary, signal }): Promise<SttResult> {
      const forced = language === 'auto' ? null : language;
      let body = await call(wav, forced, vocabulary, signal);
      let detected = forced ?? normalizeLanguage(body.language);
      let billed = Math.max(MIN_BILLED_SEC, body.duration ?? 0);
      // Seulement français et anglais : si Whisper croit entendre autre chose, on force le français.
      if (detected === 'other') {
        body = await call(wav, 'fr', vocabulary, signal);
        detected = 'fr';
        billed += Math.max(MIN_BILLED_SEC, body.duration ?? 0);
      }
      return { text: body.text.trim(), language: detected, billedSec: billed };
    },
  };
}
