// Saisie de la clé : elle part au processus principal pour être chiffrée, l'UI ne la relit jamais.
interface KeysBridge {
  saveKey(name: 'groq', value: string): Promise<boolean>;
  keyStatus(): Promise<{ groq: boolean }>;
  pasteGroqKey(): Promise<boolean>;
}
const bridge = (window as unknown as { murmure: KeysBridge }).murmure;

const form = document.getElementById('form') as HTMLFormElement;
const input = document.getElementById('key') as HTMLInputElement;
const statusEl = document.getElementById('status')!;

async function refresh(): Promise<void> {
  const { groq } = await bridge.keyStatus();
  statusEl.textContent = groq ? 'Une clé est enregistrée.' : 'Aucune clé : le moteur local est utilisé.';
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = input.value.trim();
  if (!value) return;
  await bridge.saveKey('groq', value);
  input.value = '';
  statusEl.textContent = 'Clé enregistrée. Choisissez « Moteur : Groq » dans le menu de l’icône.';
});

document.getElementById('paste')!.addEventListener('click', async () => {
  const ok = await bridge.pasteGroqKey();
  statusEl.textContent = ok
    ? 'Clé enregistrée et presse-papiers vidé. Vous pouvez fermer cette fenêtre.'
    : 'Le presse-papiers ne contient pas de clé Groq (elle commence par gsk_). Recopiez-la.';
});

document.getElementById('clear')!.addEventListener('click', async () => {
  await bridge.saveKey('groq', '');
  await refresh();
});

void refresh();

export {};
