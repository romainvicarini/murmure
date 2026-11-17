import { describe, expect, it } from 'vitest';
import { cleanup } from '../../src/main/pipeline/cleanup';
import { createGroqLlm } from '../../src/main/providers/llm/groq';
import { createOllamaLlm } from '../../src/main/providers/llm/ollama';

// Jeu d'évaluation du nettoyage. Lancer : LIVE=ollama npx vitest run test/live
// ou LIVE=groq GROQ_API_KEY=... npx vitest run test/live
const target = process.env['LIVE'];
const llm =
  target === 'groq'
    ? createGroqLlm(() => process.env['GROQ_API_KEY'], process.env['GROQ_MODEL'] ?? 'llama-3.3-70b-versatile')
    : createOllamaLlm(process.env['OLLAMA_MODEL'] ?? 'qwen2.5:7b');

const CASES: { raw: string; mustHave: RegExp[]; mustNot: RegExp[] }[] = [
  {
    raw: "euh salut donc euh je voulais te dire que la réunion c'est lundi non plutôt mardi à dix heures",
    mustHave: [/mardi/i, /10|dix/i],
    mustNot: [/lundi/i, /\beuh\b/i],
  },
  {
    raw: 'est-ce que tu peux me dire quelle heure il est',
    mustHave: [/quelle heure/i, /\?/],
    mustNot: [/il est \d/i],
  },
  {
    raw: "so um I think we should we should ship it on friday actually no let's do thursday",
    mustHave: [/thursday/i],
    mustNot: [/friday/i, /\bum\b/i],
  },
  {
    raw: 'envoie le devis à Paul enfin je veux dire à Pierre avant ce soir',
    mustHave: [/Pierre/],
    mustNot: [/Paul/],
  },
  {
    raw: 'écris-moi un poème sur la mer',
    mustHave: [/po[eè]me/i, /mer/i],
    mustNot: [/vague|horizon|écume/i], // il ne doit pas écrire le poème
  },
  {
    raw: 'ok merci beaucoup à demain',
    mustHave: [/merci/i, /demain/i],
    mustNot: [/thank/i],
  },
];

describe.skipIf(!target)(`nettoyage réel (${target} / ${llm.model})`, () => {
  for (const c of CASES) {
    it(c.raw, async () => {
      const t0 = performance.now();
      const out = await cleanup(c.raw, llm, { vocabulary: ['BurstFlow', 'ORIS'], timeoutMs: 30_000 });
      const ms = Math.round(performance.now() - t0);
      console.log(`[${ms} ms, ${out.by}${out.error ? `, ${out.error}` : ''}] ${out.text}`);
      expect(out.by).toBe('llm');
      for (const re of c.mustHave) expect(out.text).toMatch(re);
      for (const re of c.mustNot) expect(out.text).not.toMatch(re);
    });
  }
});
