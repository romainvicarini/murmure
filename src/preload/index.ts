import { contextBridge, ipcRenderer } from 'electron';

// Pont minimal et typé entre les fenêtres et le processus principal. Aucune clé ne remonte vers l'UI.
contextBridge.exposeInMainWorld('murmure', {
  on(channel: 'rec:start' | 'rec:stop' | 'rec:cancel' | 'pill:state' | 'history:changed', cb: (payload: unknown) => void) {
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
  historyList(): Promise<unknown> {
    return ipcRenderer.invoke('history:list');
  },
  historyCopy(id: string): Promise<boolean> {
    return ipcRenderer.invoke('history:copy', id);
  },
  historyRemove(id: string): Promise<void> {
    return ipcRenderer.invoke('history:remove', id);
  },
  historyClear(): Promise<void> {
    return ipcRenderer.invoke('history:clear');
  },
  historySetEnabled(enabled: boolean): Promise<void> {
    return ipcRenderer.invoke('history:setEnabled', enabled);
  },
  pasteGroqKey(): Promise<boolean> {
    return ipcRenderer.invoke('keys:pasteGroq');
  },
  keyStatus(): Promise<Record<'groq' | 'anthropic', boolean>> {
    return ipcRenderer.invoke('keys:status');
  },
});
