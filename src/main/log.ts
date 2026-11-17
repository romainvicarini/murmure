import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Une ligne JSON par évènement. Jamais de clé API ; le texte dicté seulement si logText est activé.
let logFile: string | null = null;
const SECRET_PATTERNS = [/gsk_[A-Za-z0-9]{20,}/g, /sk-ant-[A-Za-z0-9_-]{20,}/g, /sk-[A-Za-z0-9_-]{20,}/g];

export function initLog(dir: string): void {
  mkdirSync(dir, { recursive: true });
  logFile = join(dir, 'murmure.log');
}

export function redact(value: string): string {
  return SECRET_PATTERNS.reduce((s, re) => s.replace(re, '[clé masquée]'), value);
}

export function log(event: string, data: Record<string, unknown> = {}): void {
  const line = redact(JSON.stringify({ ts: new Date().toISOString(), event, ...data }));
  console.log(line);
  if (logFile) {
    try {
      appendFileSync(logFile, line + '\n');
    } catch {
      // le log ne doit jamais faire tomber la dictée
    }
  }
}
