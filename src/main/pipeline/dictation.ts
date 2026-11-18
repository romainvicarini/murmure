import { writeFileSync } from 'node:fs';
import { insertText } from '../insert/inserter';
import { type ForegroundApp, foregroundApp } from '../insert/win32';
import { log } from '../log';
import { type SttProvider, SttUnavailableError } from '../providers/stt/types';
import type { Settings } from '../store/settings';
import type { HoldEvent } from '../hotkeys/hold';
import type { LlmProvider } from '../providers/llm/types';
import { cleanup } from './cleanup';
import { countWords, stripPhantoms } from './text';

export type PillState = 'idle' | 'listening' | 'processing' | 'success' | 'error';

export interface PillPort {
  send(channel: 'rec:start', opts: { deviceId: string | null }): void;
  send(channel: 'rec:stop' | 'rec:cancel'): void;
  send(channel: 'pill:state', state: { state: PillState; message?: string; badge?: string }): void;
}

export interface RecordingMeta {
  durationMs: number;
  peakRms: number;
  sampleRate: number;
  samples: number;
}

const SILENCE_RMS = 0.008; // en dessous : on n'envoie rien au STT
const GROQ_USD_PER_SEC = 0.04 / 3600;

interface Session {
  app: ForegroundApp;
  releasedAt: number | null;
  maxTimer: NodeJS.Timeout;
}

export function createDictation(deps: {
  settings: Settings;
  pill: PillPort;
  stt: () => { primary: SttProvider; fallback: SttProvider | null };
  llm: () => { provider: LlmProvider | null; timeoutMs: number };
  onDictated: (d: { text: string; app: string; words: number; inserted: boolean }) => void;
}) {
  const { settings, pill } = deps;
  let session: Session | null = null;

  function onHold(e: HoldEvent): void {
    if (e.type === 'start') {
      const app = foregroundApp();
      const maxTimer = setTimeout(() => {
        log('dictation.max_duration', { sec: settings.maxDictationSec });
        stop();
      }, settings.maxDictationSec * 1000);
      session = { app, releasedAt: null, maxTimer };
      pill.send('rec:start', { deviceId: settings.micDeviceId });
      pill.send('pill:state', { state: 'listening' });
      return;
    }
    if (e.type === 'stop') {
      stop();
      return;
    }
    if (session) {
      clearTimeout(session.maxTimer);
      session = null;
      pill.send('rec:cancel');
      pill.send('pill:state', { state: 'idle' });
      if (e.reason !== 'other-key') log('dictation.cancel', { reason: e.reason });
    }
  }

  function stop(): void {
    if (!session || session.releasedAt !== null) return;
    clearTimeout(session.maxTimer);
    session.releasedAt = performance.now();
    pill.send('rec:stop');
    pill.send('pill:state', { state: 'processing' });
  }

  async function onRecording(wav: Buffer, meta: RecordingMeta): Promise<void> {
    const s = session;
    session = null;
    if (!s || s.releasedAt === null) return; // annulée entre-temps
    const t = { released: s.releasedAt, wav: performance.now(), stt: 0, insert: 0 };
    // Débogage uniquement (jamais par défaut) : garde le dernier audio pour l'analyser.
    const debugWav = process.env['MURMURE_DEBUG_WAV'];
    if (debugWav) writeFileSync(debugWav, wav);

    if (meta.peakRms < SILENCE_RMS) {
      log('dictation', { status: 'empty', audioMs: meta.durationMs, peakRms: round(meta.peakRms, 4) });
      pill.send('pill:state', { state: 'idle' });
      return;
    }

    const { primary, fallback } = deps.stt();
    let provider = primary;
    let result;
    try {
      try {
        result = await primary.transcribe(wav, { language: settings.language, vocabulary: [] });
      } catch (err) {
        if (!(err instanceof SttUnavailableError) || !fallback) throw err;
        log('stt.fallback', { from: primary.id, to: fallback.id, reason: err.reason });
        provider = fallback;
        result = await fallback.transcribe(wav, { language: settings.language, vocabulary: [] });
      }
    } catch (err) {
      log('dictation', { status: 'error', stage: 'stt', error: (err as Error).message });
      pill.send('pill:state', { state: 'error', message: 'Transcription impossible' });
      return;
    }
    t.stt = performance.now();

    const text = stripPhantoms(result.text);
    if (!text) {
      log('dictation', { status: 'empty', stt: provider.id, audioMs: meta.durationMs, peakRms: round(meta.peakRms, 4) });
      pill.send('pill:state', { state: 'idle' });
      return;
    }

    const { provider: llm, timeoutMs } = deps.llm();
    const cleaned = await cleanup(text, llm, { vocabulary: [], timeoutMs });
    const llmEnd = performance.now();
    if (cleaned.error) log('cleanup.fallback', { model: llm?.model, error: cleaned.error });

    const inserted = await insertText(cleaned.text, s.app, settings);
    t.insert = performance.now();
    deps.onDictated({ text: cleaned.text, app: s.app.exe, words: countWords(cleaned.text), inserted: inserted.ok });

    const latencyMs = {
      stop: Math.round(t.wav - t.released),
      stt: Math.round(t.stt - t.wav),
      llm: Math.round(llmEnd - t.stt),
      insert: Math.round(t.insert - llmEnd),
      total: Math.round(t.insert - t.released),
    };
    log('dictation', {
      status: inserted.ok ? 'ok' : s.app.textTarget ? 'insert_failed' : 'no_target',
      app: s.app.exe,
      stt: provider.id,
      language: result.language,
      peakRms: round(meta.peakRms, 4),
      sampleRate: meta.sampleRate,
      audioSec: round(meta.samples / meta.sampleRate, 2),
      audioMs: meta.durationMs,
      words: countWords(cleaned.text),
      cleanup: cleaned.by,
      llmModel: cleaned.model,
      llmTokens: cleaned.inputTokens + cleaned.outputTokens,
      method: inserted.method,
      snapshotMs: inserted.snapshotMs,
      latencyMs,
      costUsd: round(result.billedSec * (provider.id === 'groq' ? GROQ_USD_PER_SEC : 0), 6),
      ...(settings.logText ? { raw: text, text: cleaned.text } : {}),
    });

    if (inserted.ok) {
      pill.send('pill:state', { state: 'success', badge: provider.id === 'local' ? 'local' : undefined });
    } else {
      pill.send('pill:state', {
        state: 'error',
        message: s.app.elevated
          ? 'Fenêtre admin : texte copié'
          : !s.app.textTarget
            ? 'Copié : Ctrl+V pour coller'
            : 'Texte copié, Ctrl+V pour coller',
      });
    }
  }

  function onRecordingError(message: string): void {
    if (session) clearTimeout(session.maxTimer);
    session = null;
    log('dictation', { status: 'error', stage: 'mic', error: message });
    pill.send('pill:state', { state: 'error', message: 'Micro indisponible' });
  }

  return { onHold, onRecording, onRecordingError };
}

function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
