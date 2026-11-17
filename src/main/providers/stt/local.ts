import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { log } from '../../log';
import { normalizeLanguage, type SttProvider, SttUnavailableError } from './types';

// faster-whisper tourne dans un petit serveur Python local (sidecar), modèle gardé en mémoire.
export function createLocalStt(sidecarDir: string, model: string): SttProvider & { start(): Promise<void>; stop(): void } {
  let proc: ChildProcess | null = null;
  let port: number | null = null;
  let starting: Promise<void> | null = null;

  function start(): Promise<void> {
    if (port) return Promise.resolve();
    if (starting) return starting;
    const python = join(sidecarDir, '.venv', 'Scripts', 'python.exe');
    if (!existsSync(python)) {
      return Promise.reject(new SttUnavailableError('Modèle local non installé (npm run sidecar:setup)', 'server'));
    }
    starting = new Promise<void>((resolve, reject) => {
      proc = spawn(python, ['-I', join(sidecarDir, 'stt_server.py'), '--model', model], { windowsHide: true });
      proc.stdout?.on('data', (chunk: Buffer) => {
        const m = /READY (\d+)/.exec(chunk.toString());
        if (m) {
          port = Number(m[1]);
          log('stt.local.ready', { model, port });
          resolve();
        }
      });
      proc.stderr?.on('data', (chunk: Buffer) => log('stt.local.stderr', { line: chunk.toString().slice(0, 300) }));
      proc.on('exit', (code) => {
        log('stt.local.exit', { code });
        proc = null;
        port = null;
        starting = null;
        reject(new SttUnavailableError('Le modèle local s’est arrêté', 'server'));
      });
    });
    return starting;
  }

  return {
    id: 'local',
    start,
    stop() {
      proc?.kill();
    },
    async transcribe(wav, { language, vocabulary, signal }) {
      await start();
      const params = new URLSearchParams({ language, prompt: vocabulary.join(', ') });
      const res = await fetch(`http://127.0.0.1:${port}/transcribe?${params}`, {
        method: 'POST',
        body: new Uint8Array(wav),
        signal,
      });
      if (!res.ok) throw new SttUnavailableError(`Modèle local : erreur ${res.status}`, 'server');
      const body = (await res.json()) as { text: string; language: string };
      const detected = normalizeLanguage(body.language);
      return { text: body.text.trim(), language: detected === 'other' ? 'fr' : detected, billedSec: 0 };
    },
  };
}
