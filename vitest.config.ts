import { defineConfig } from 'vitest/config';

// Les tests « live » appellent un vrai modèle (Ollama ou Groq) : seulement avec LIVE=ollama|groq.
export default defineConfig({
  test: {
    exclude: process.env['LIVE'] ? ['node_modules/**'] : ['node_modules/**', 'test/live/**'],
    testTimeout: 60_000,
  },
});
