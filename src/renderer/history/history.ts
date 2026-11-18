// Fenêtre historique : liste des dictées gardées en local, recherche, copie, suppression.
interface Entry {
  id: string;
  ts: string;
  text: string;
  app: string;
  words: number;
  inserted: boolean;
}
interface HistoryBridge {
  historyList(): Promise<{ enabled: boolean; entries: Entry[] }>;
  historyCopy(id: string): Promise<boolean>;
  historyRemove(id: string): Promise<void>;
  historyClear(): Promise<void>;
  historySetEnabled(enabled: boolean): Promise<void>;
  on(channel: 'history:changed', cb: () => void): void;
}
const bridge = (window as unknown as { murmure: HistoryBridge }).murmure;

const list = document.getElementById('list')!;
const stats = document.getElementById('stats')!;
const search = document.getElementById('search') as HTMLInputElement;
const enabledBox = document.getElementById('enabled') as HTMLInputElement;
const clearBtn = document.getElementById('clear') as HTMLButtonElement;
const toast = document.getElementById('toast')!;

let entries: Entry[] = [];
let enabled = true;
let toastTimer: number | undefined;
let confirmTimer: number | undefined;

const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const numFmt = new Intl.NumberFormat('fr-FR');

function dayLabel(d: Date): string {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Aujourd'hui";
  if (d.toDateString() === yesterday.toDateString()) return 'Hier';
  const s = dayFmt.format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function appLabel(exe: string): string {
  return exe.replace(/\.exe$/, '');
}

function showToast(message: string): void {
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), 1600);
}

function button(label: string, onClick: () => void, extra = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (extra) b.className = extra;
  b.addEventListener('click', onClick);
  return b;
}

function render(): void {
  const totalWords = entries.reduce((n, e) => n + e.words, 0);
  stats.textContent = `${numFmt.format(entries.length)} dictée${entries.length > 1 ? 's' : ''} · ${numFmt.format(totalWords)} mot${totalWords > 1 ? 's' : ''}`;
  enabledBox.checked = enabled;
  clearBtn.disabled = entries.length === 0;

  const q = search.value.trim().toLowerCase();
  const shown = q ? entries.filter((e) => e.text.toLowerCase().includes(q)) : entries;
  list.replaceChildren();

  if (shown.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = q
      ? 'Aucune dictée ne contient ce texte.'
      : enabled
        ? 'Rien pour l’instant. Maintenez Ctrl droit, parlez, relâchez : vos dictées s’afficheront ici.'
        : 'Historique désactivé : les prochaines dictées ne seront pas gardées.';
    list.append(p);
    return;
  }

  let currentDay = '';
  for (const e of shown) {
    const date = new Date(e.ts);
    const day = dayLabel(date);
    if (day !== currentDay) {
      currentDay = day;
      const h = document.createElement('h2');
      h.textContent = day;
      list.append(h);
    }
    const row = document.createElement('article');
    row.className = 'entry';

    const time = document.createElement('time');
    time.className = 'time';
    time.dateTime = e.ts;
    time.textContent = timeFmt.format(date);

    const body = document.createElement('div');
    const text = document.createElement('div');
    text.className = 'text';
    text.textContent = e.text;
    body.append(text);
    const meta = [e.app && appLabel(e.app), !e.inserted && 'non collé, gardé ici'].filter(Boolean).join(' · ');
    if (meta) {
      const m = document.createElement('span');
      m.className = 'meta';
      m.textContent = meta;
      body.append(m);
    }

    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(
      button('Copier', async () => {
        if (await bridge.historyCopy(e.id)) showToast('Copié dans le presse-papiers');
      }),
      button('Supprimer', () => void bridge.historyRemove(e.id), 'ghost'),
    );

    row.append(time, body, actions);
    list.append(row);
  }
}

async function refresh(): Promise<void> {
  const data = await bridge.historyList();
  entries = data.entries;
  enabled = data.enabled;
  render();
}

search.addEventListener('input', render);
enabledBox.addEventListener('change', () => void bridge.historySetEnabled(enabledBox.checked).then(refresh));

// Double clic de sécurité au lieu d'une boîte de dialogue.
clearBtn.addEventListener('click', async () => {
  if (clearBtn.dataset['confirm']) {
    window.clearTimeout(confirmTimer);
    delete clearBtn.dataset['confirm'];
    clearBtn.textContent = 'Tout effacer';
    await bridge.historyClear();
    showToast('Historique effacé');
    return;
  }
  clearBtn.dataset['confirm'] = '1';
  clearBtn.textContent = 'Cliquer à nouveau pour confirmer';
  confirmTimer = window.setTimeout(() => {
    delete clearBtn.dataset['confirm'];
    clearBtn.textContent = 'Tout effacer';
  }, 3000);
});

bridge.on('history:changed', () => void refresh());
void refresh();

export {};
