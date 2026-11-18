import { clipboard, ClipboardItem } from 'electron';
import type { Settings } from '../store/settings';
import { type ForegroundApp, sendPaste, typeText } from './win32';

export type InsertResult = { method: 'paste' | 'type' | 'clipboard-only'; ok: boolean; snapshotMs: number };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// clipboard.read() est paresseux : on matérialise chaque format tout de suite,
// sinon les données disparaissent dès qu'on écrit notre texte.
async function snapshot(): Promise<ClipboardItem[]> {
  const items = await clipboard.read();
  return Promise.all(
    items.map(async (item) => {
      const entries = await Promise.all(
        item.types.map(async (type) => [type, await item.getType(type)] as const),
      );
      return new ClipboardItem(Object.fromEntries(entries) as Record<string, Blob>);
    }),
  );
}

async function restore(items: ClipboardItem[]): Promise<void> {
  if (items.length === 0) clipboard.clear();
  else await clipboard.write(items);
}

export async function insertText(text: string, app: ForegroundApp, settings: Settings): Promise<InsertResult> {
  // Fenêtre admin : Windows bloque nos touches (UIPI). On laisse le texte au presse-papiers.
  // Pas de champ texte actif (bureau, barre des tâches) : idem, le texte attend au presse-papiers.
  if (app.elevated || !app.textTarget) {
    await clipboard.writeText(text);
    return { method: 'clipboard-only', ok: false, snapshotMs: 0 };
  }
  if (settings.insert.typeApps.includes(app.exe)) {
    return { method: 'type', ok: typeText(text), snapshotMs: 0 };
  }

  const t0 = performance.now();
  const previous = await snapshot().catch(() => [] as ClipboardItem[]);
  const snapshotMs = Math.round(performance.now() - t0);
  await clipboard.writeText(text);
  await sleep(20);
  if (!sendPaste()) {
    await restore(previous);
    return { method: 'type', ok: typeText(text), snapshotMs };
  }

  // On restaure plus tard, sauf si l'utilisateur a copié autre chose entre-temps.
  const delay = settings.insert.perAppRestoreMs[app.exe] ?? settings.insert.restoreDelayMs;
  setTimeout(async () => {
    if ((await clipboard.readText()) === text) await restore(previous);
  }, delay);
  return { method: 'paste', ok: true, snapshotMs };
}
