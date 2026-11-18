import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type Language = 'fr' | 'en' | 'auto';

export interface Settings {
  language: Language;
  dictateKey: string;            // nom de touche uiohook, ex. 'CtrlRight'
  minPressMs: number;            // appui plus court = ignoré
  maxDictationSec: number;
  micDeviceId: string | null;
  stt: { provider: 'groq' | 'local'; groqModel: string; localModel: string };
  // Nettoyage IA : Groq quand le moteur Groq est actif ; en local, Ollama (lent, ~4 s) ou règles (instantané).
  llm: { groqModel: string; groqTimeoutMs: number; localCleanup: 'ollama' | 'rules'; ollamaModel: string; ollamaTimeoutMs: number };
  launchAtStartup: boolean;
  insert: { restoreDelayMs: number; perAppRestoreMs: Record<string, number>; typeApps: string[] };
  logText: boolean;
  history: { enabled: boolean; maxEntries: number }; // texte des dictées gardé en local (history.jsonl)
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'fr', // 'auto' = détection limitée au français et à l'anglais (moins fiable sur les phrases courtes)
  dictateKey: 'CtrlRight',
  minPressMs: 350,
  maxDictationSec: 300,
  micDeviceId: null,
  stt: { provider: 'groq', groqModel: 'whisper-large-v3-turbo', localModel: 'small' },
  llm: {
    groqModel: 'llama-3.3-70b-versatile',
    groqTimeoutMs: 3000,
    // Règles par défaut : sur CPU seul, Ollama met ~6 s à chaud et bien plus si un autre programme le sollicite.
    localCleanup: 'rules',
    ollamaModel: 'qwen2.5:7b',
    ollamaTimeoutMs: 8000,
  },
  launchAtStartup: true,
  insert: {
    restoreDelayMs: 400,
    // applis lentes à lire le presse-papiers : on attend plus avant de restaurer
    perAppRestoreMs: { 'winword.exe': 1500, 'outlook.exe': 1500, 'olk.exe': 1500, 'mstsc.exe': 3000 },
    typeApps: [],
  },
  logText: false,
  history: { enabled: true, maxEntries: 2000 },
};

export function saveSettings(dir: string, settings: Settings): void {
  writeFileSync(join(dir, 'settings.json'), JSON.stringify(settings, null, 2));
}

export function loadSettings(dir: string): Settings {
  const file = join(dir, 'settings.json');
  if (!existsSync(file)) {
    writeFileSync(file, JSON.stringify(DEFAULT_SETTINGS, null, 2));
    return structuredClone(DEFAULT_SETTINGS);
  }
  const user = JSON.parse(readFileSync(file, 'utf8')) as Partial<Settings>;
  return {
    ...DEFAULT_SETTINGS,
    ...user,
    stt: { ...DEFAULT_SETTINGS.stt, ...user.stt },
    llm: { ...DEFAULT_SETTINGS.llm, ...user.llm },
    insert: { ...DEFAULT_SETTINGS.insert, ...user.insert },
    history: { ...DEFAULT_SETTINGS.history, ...user.history },
  };
}
