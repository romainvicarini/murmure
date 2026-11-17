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
  insert: { restoreDelayMs: number; perAppRestoreMs: Record<string, number>; typeApps: string[] };
  logText: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'auto', // détection limitée au français et à l'anglais
  dictateKey: 'CtrlRight',
  minPressMs: 350,
  maxDictationSec: 300,
  micDeviceId: null,
  stt: { provider: 'groq', groqModel: 'whisper-large-v3-turbo', localModel: 'base' },
  insert: {
    restoreDelayMs: 400,
    // applis lentes à lire le presse-papiers : on attend plus avant de restaurer
    perAppRestoreMs: { 'winword.exe': 1500, 'outlook.exe': 1500, 'olk.exe': 1500, 'mstsc.exe': 3000 },
    typeApps: [],
  },
  logText: false,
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
    insert: { ...DEFAULT_SETTINGS.insert, ...user.insert },
  };
}
