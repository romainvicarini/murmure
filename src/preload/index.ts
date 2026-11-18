import { contextBridge, ipcRenderer } from 'electron';

// Pont minimal et typé entre les fenêtres et le processus principal. Aucune clé ne remonte vers l'UI.
contextBridge.exposeInMainWorld('murmure', {
  on(channel: 'rec:start' | 'rec:stop' | 'rec:cancel' | 'pill:state', cb: (payload: unknown) => void) {
    ipcRenderer.on(channel, (_e, payload) => cb(payload));
  },
  sendRecording(wav: ArrayBuffer, meta: { durationMs: number; peakRms: number; sampleRate: number; samples: number }) {
    ipcRenderer.send('rec:done', wav, meta);
  },
  sendRecordingError(message: string) {
    ipcRenderer.send('rec:error', message);
  },
  saveKey(name: 'groq' | 'anthropic', value: string): Promise<boolean> {
    return ipcRenderer.invoke('keys:save', name, value);
  },
  pasteGroqKey(): Promise<boolean> {
    return ipcRenderer.invoke('keys:pasteGroq');
  },
  keyStatus(): Promise<Record<'groq' | 'anthropic', boolean>> {
    return ipcRenderer.invoke('keys:status');
  },
});
