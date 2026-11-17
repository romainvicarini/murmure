import { describe, expect, it } from 'vitest';
import { cleanup, looksLikeCleanup, stripWrapping } from '../src/main/pipeline/cleanup';
import type { LlmProvider } from '../src/main/providers/llm/types';

const fake = (reply: string | Error): LlmProvider => ({
  id: 'fake',
  model: 'fake-1',
  async complete() {
    if (reply instanceof Error) throw reply;
    return { text: reply, inputTokens: 10, outputTokens: 5 };
  },
});
const opts = { vocabulary: [], timeoutMs: 1000 };
const raw = "euh la réunion c'est lundi non plutôt mardi à dix heures";

describe('cleanup', () => {
  it('utilise la sortie du modèle quand elle ressemble à un nettoyage', async () => {
    const out = await cleanup(raw, fake('La réunion est mardi à 10 h.'), opts);
    expect(out).toMatchObject({ text: 'La réunion est mardi à 10 h.', by: 'llm', model: 'fake-1' });
  });

  it('retombe sur les règles si le modèle répond au lieu de nettoyer', async () => {
    const out = await cleanup('quelle heure est-il', fake('Voici la réponse : il est 15 h.'), opts);
    expect(out.by).toBe('rules');
    expect(out.text).toBe('Quelle heure est-il');
  });

  it('retombe sur les règles si le modèle plante, sans perdre la dictée', async () => {
    const out = await cleanup(raw, fake(new Error('réseau')), opts);
    expect(out).toMatchObject({ by: 'rules', error: 'réseau' });
    expect(out.text).not.toMatch(/euh/);
  });

  it('sans modèle, nettoie par règles', async () => {
    const out = await cleanup('euh bonjour bonjour à tous', null, opts);
    expect(out).toMatchObject({ text: 'Bonjour à tous', by: 'rules' });
  });
});

describe('looksLikeCleanup', () => {
  it('refuse une sortie vide ou beaucoup trop longue', () => {
    expect(looksLikeCleanup('bonjour', '')).toBe(false);
    expect(looksLikeCleanup('ok', 'x'.repeat(200))).toBe(false);
  });
  it('accepte une sortie proche', () => {
    expect(looksLikeCleanup(raw, 'La réunion est mardi à 10 h.')).toBe(true);
  });
});

describe('stripWrapping', () => {
  it('retire balises et guillemets ajoutés par le modèle', () => {
    expect(stripWrapping('<dictee>Bonjour.</dictee>')).toBe('Bonjour.');
    expect(stripWrapping('« Bonjour. »')).toBe('Bonjour.');
  });
});
