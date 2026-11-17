// Fenêtre pilule : affiche l'état et capture le micro (PCM 16 kHz mono → WAV envoyé au processus principal).
type PillState = 'idle' | 'listening' | 'processing' | 'success' | 'error';

interface MurmureBridge {
  on(channel: 'rec:start' | 'rec:stop' | 'rec:cancel' | 'pill:state', cb: (payload: unknown) => void): void;
  sendRecording(wav: ArrayBuffer, meta: { durationMs: number; peakRms: number; sampleRate: number; samples: number }): void;
  sendRecordingError(message: string): void;
}
declare global {
  interface Window {
    murmure: MurmureBridge;
  }
}

const SAMPLE_RATE = 16000;
const LABELS: Record<PillState, string> = {
  idle: '',
  listening: 'Écoute',
  processing: 'Transcription…',
  success: 'Inséré',
  error: 'Erreur',
};

const pill = document.getElementById('pill')!;
const label = pill.querySelector<HTMLElement>('.label')!;
const badge = pill.querySelector<HTMLElement>('.badge')!;
const barsEl = pill.querySelector<HTMLElement>('.bars')!;
const bars = Array.from({ length: 12 }, () => barsEl.appendChild(document.createElement('i')));
let resetTimer: number | undefined;

function setState({ state, message, badge: badgeText }: { state: PillState; message?: string; badge?: string }): void {
  window.clearTimeout(resetTimer);
  pill.dataset['state'] = state;
  label.textContent = message ?? LABELS[state];
  badge.hidden = !badgeText;
  badge.textContent = badgeText ?? '';
  if (state === 'success') resetTimer = window.setTimeout(() => setState({ state: 'idle' }), 600);
  if (state === 'error') resetTimer = window.setTimeout(() => setState({ state: 'idle' }), 4000);
}

// Le worklet recopie simplement les échantillons vers le thread principal.
const WORKLET = `
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('capture', Capture);`;
const workletUrl = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));

interface Recording {
  ctx: AudioContext;
  stream: MediaStream;
  chunks: Float32Array[];
  peakRms: number;
  startedAt: number;
}
let opening: Promise<Recording | null> | null = null;

async function open(deviceId: string | null): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: deviceId ? { exact: deviceId } : undefined,
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  await ctx.audioWorklet.addModule(workletUrl);
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'capture');
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(node).connect(mute).connect(ctx.destination);

  const rec: Recording = { ctx, stream, chunks: [], peakRms: 0, startedAt: performance.now() };
  let frame = 0;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    rec.chunks.push(e.data);
    let sum = 0;
    for (const v of e.data) sum += v * v;
    const rms = Math.sqrt(sum / e.data.length);
    rec.peakRms = Math.max(rec.peakRms, rms);
    const bar = bars[frame++ % bars.length]!;
    bar.style.height = `${Math.min(18, 3 + rms * 120)}px`;
  };
  return rec;
}

async function close(rec: Recording): Promise<void> {
  rec.stream.getTracks().forEach((t) => t.stop());
  await rec.ctx.close();
}

// L'en-tête prend la fréquence réelle du contexte audio (Windows peut imposer 48 kHz au lieu de 16 kHz).
function encodeWav(chunks: Float32Array[], sampleRate: number): ArrayBuffer {
  const length = chunks.reduce((n, c) => n + c.length, 0);
  const buf = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buf);
  const writeStr = (offset: number, s: string) => [...s].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, length * 2, true);
  let offset = 44;
  for (const chunk of chunks) {
    for (const v of chunk) {
      const s = Math.max(-1, Math.min(1, v));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return buf;
}

window.murmure.on('pill:state', (payload) => setState(payload as { state: PillState }));

window.murmure.on('rec:start', (payload) => {
  const { deviceId } = payload as { deviceId: string | null };
  opening = open(deviceId).catch((err: Error) => {
    window.murmure.sendRecordingError(`Micro indisponible : ${err.message}`);
    return null;
  });
});

window.murmure.on('rec:stop', async () => {
  const rec = await opening;
  opening = null;
  if (!rec) return;
  const durationMs = Math.round(performance.now() - rec.startedAt);
  const sampleRate = rec.ctx.sampleRate;
  const samples = rec.chunks.reduce((n, c) => n + c.length, 0);
  await close(rec);
  window.murmure.sendRecording(encodeWav(rec.chunks, sampleRate), { durationMs, peakRms: rec.peakRms, sampleRate, samples });
});

window.murmure.on('rec:cancel', async () => {
  const rec = await opening;
  opening = null;
  if (rec) await close(rec);
});

export {};
