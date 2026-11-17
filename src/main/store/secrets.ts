import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { safeStorage } from 'electron';

// Clés API chiffrées par DPAPI (session Windows). Jamais écrites en clair, jamais renvoyées à l'UI.
export type SecretName = 'groq' | 'anthropic';
type Secrets = Partial<Record<SecretName, string>>;

let file = '';

export function initSecrets(dir: string): void {
  file = join(dir, 'secrets.bin');
}

function readAll(): Secrets {
  if (!existsSync(file)) return {};
  return JSON.parse(safeStorage.decryptString(readFileSync(file))) as Secrets;
}

export function getSecret(name: SecretName): string | undefined {
  return readAll()[name];
}

export function hasSecret(name: SecretName): boolean {
  return Boolean(readAll()[name]);
}

export function setSecret(name: SecretName, value: string): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Chiffrement Windows indisponible');
  const all = readAll();
  if (value) all[name] = value.trim();
  else delete all[name];
  writeFileSync(file, safeStorage.encryptString(JSON.stringify(all)));
}
