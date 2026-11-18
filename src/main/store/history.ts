import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

// Historique local des dictées (history.jsonl, une entrée par ligne). Jamais envoyé nulle part.
export interface HistoryEntry {
  id: string;
  ts: string;        // ISO 8601
  text: string;      // texte final inséré
  app: string;       // exe de l'appli visée, ex. 'slack.exe'
  words: number;
  inserted: boolean; // false : pas de champ texte, le texte est resté au presse-papiers
}

export interface HistoryStore {
  list(): HistoryEntry[]; // plus récent en premier
  add(entry: Omit<HistoryEntry, 'id' | 'ts'>, now?: Date): HistoryEntry;
  remove(id: string): void;
  clear(): void;
}

export function createHistory(dir: string, maxEntries: number): HistoryStore {
  const file = join(dir, 'history.jsonl');
  let entries: HistoryEntry[] = [];
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        entries.push(JSON.parse(line) as HistoryEntry);
      } catch {
        // ligne abîmée (coupure pendant l'écriture) : ignorée
      }
    }
  }

  function rewrite(): void {
    writeFileSync(file, entries.map((e) => JSON.stringify(e) + '\n').join(''));
  }

  if (entries.length > maxEntries) {
    entries = entries.slice(-maxEntries);
    rewrite();
  }

  return {
    list: () => [...entries].reverse(),
    add(entry, now = new Date()) {
      const full: HistoryEntry = { id: randomUUID(), ts: now.toISOString(), ...entry };
      entries.push(full);
      if (entries.length > maxEntries) {
        entries = entries.slice(-maxEntries);
        rewrite();
      } else {
        appendFileSync(file, JSON.stringify(full) + '\n');
      }
      return full;
    },
    remove(id) {
      entries = entries.filter((e) => e.id !== id);
      rewrite();
    },
    clear() {
      entries = [];
      rewrite();
    },
  };
}
