export type SttLanguage = 'fr' | 'en' | 'auto';

export interface SttResult {
  text: string;
  language: 'fr' | 'en' | 'other';
  billedSec: number;
}

export interface SttProvider {
  id: string;
  transcribe(wav: Buffer, opts: { language: SttLanguage; vocabulary: string[]; signal?: AbortSignal }): Promise<SttResult>;
}

// Quota atteint ou clé refusée : l'appelant bascule sur le local au lieu de réessayer.
export class SttUnavailableError extends Error {
  constructor(message: string, readonly reason: 'quota' | 'auth' | 'network' | 'server') {
    super(message);
  }
}

export function normalizeLanguage(raw: string | undefined): SttResult['language'] {
  const v = (raw ?? '').toLowerCase();
  if (v === 'fr' || v === 'french') return 'fr';
  if (v === 'en' || v === 'english') return 'en';
  return 'other';
}
