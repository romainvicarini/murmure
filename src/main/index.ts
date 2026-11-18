import { join } from 'node:path';
import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeImage, screen, session, shell, Tray } from 'electron';
import { startHoldHook } from './hotkeys/hook';
import { initLog, log } from './log';
import { createDictation, type PillPort, type RecordingMeta } from './pipeline/dictation';
import { createGroqLlm } from './providers/llm/groq';
import { createOllamaLlm } from './providers/llm/ollama';
import { createGroqStt } from './providers/stt/groq';
import { createLocalStt } from './providers/stt/local';
import { createHistory } from './store/history';
import { hasSecret, initSecrets, type SecretName, getSecret, setSecret } from './store/secrets';
import { loadSettings, saveSettings } from './store/settings';

// Une seule instance : la seconde s'arrête immédiatement, avant tout démarrage (hook, sidecar).
if (!app.requestSingleInstanceLock()) app.exit(0);
let onKeysChanged: () => void = () => {};
// Relancer l'app avec --keys ouvre la fenêtre de saisie de clé dans l'instance déjà active.
app.on('second-instance', (_e, argv) => {
  // Raccourci du bureau ou --history : l'app tourne déjà, on ouvre sa fenêtre principale (l'historique).
  if (argv.includes('--keys')) openKeysWindow();
  else if (argv.includes('--key-from-clipboard')) return void saveGroqKeyFromClipboard();
  else openHistoryWindow();
});

// Lit la clé dans le presse-papiers côté processus principal, la chiffre, puis vide le presse-papiers.
async function saveGroqKeyFromClipboard(): Promise<boolean> {
  const value = (await clipboard.readText()).trim();
  if (!/^gsk_\S{20,}$/.test(value)) {
    log('keys.clipboard_invalid', { length: value.length });
    return false;
  }
  setSecret('groq', value);
  await clipboard.writeText('');
  log('keys.saved', { name: 'groq', present: true, via: 'clipboard' });
  onKeysChanged();
  return true;
}

const PILL_W = 220;
const PILL_H = 56;

let pill: BrowserWindow | null = null;
let keysWin: BrowserWindow | null = null;
let historyWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let lastText = '';

function loadPage(win: BrowserWindow, page: 'pill' | 'keys' | 'history'): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) void win.loadURL(`${devUrl}/${page}/index.html`);
  else void win.loadFile(join(__dirname, `../renderer/${page}/index.html`));
}

function createPill(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay();
  const win = new BrowserWindow({
    width: PILL_W,
    height: PILL_H,
    x: Math.round(workArea.x + (workArea.width - PILL_W) / 2),
    y: workArea.y + workArea.height - PILL_H - 16,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    focusable: false, // ne vole jamais le focus de l'app où l'on dicte
    alwaysOnTop: true,
    show: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.once('ready-to-show', () => win.showInactive());
  loadPage(win, 'pill');
  return win;
}

function openKeysWindow(): void {
  if (keysWin) {
    keysWin.focus();
    return;
  }
  keysWin = new BrowserWindow({
    width: 440,
    height: 380,
    resizable: false,
    autoHideMenuBar: true,
    title: 'murmure : clé API',
    icon: windowIcon(),
    alwaysOnTop: true, // sinon elle s'ouvre souvent derrière la fenêtre active
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  });
  keysWin.on('closed', () => (keysWin = null));
  keysWin.once('ready-to-show', () => keysWin?.focus());
  loadPage(keysWin, 'keys');
}

function openHistoryWindow(): void {
  if (historyWin) {
    if (historyWin.isMinimized()) historyWin.restore();
    historyWin.focus();
    return;
  }
  historyWin = new BrowserWindow({
    width: 760,
    height: 640,
    minWidth: 480,
    minHeight: 360,
    autoHideMenuBar: true,
    title: 'murmure : historique',
    icon: windowIcon(),
    show: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  });
  historyWin.on('closed', () => (historyWin = null));
  historyWin.once('ready-to-show', () => {
    historyWin?.show();
    historyWin?.focus();
  });
  loadPage(historyWin, 'history');
}

// Icônes générées depuis resources/logo.svg (scripts/make-icons.cjs).
function resource(name: string): string {
  return app.isPackaged ? join(process.resourcesPath, name) : join(app.getAppPath(), 'resources', name);
}
const windowIcon = () => resource('icon.ico');
const trayIcon = () => nativeImage.createFromPath(resource('tray.png')); // tray@2x.png pris en charge sur écran HiDPI

app.whenReady().then(() => {
  const dataDir = app.getPath('userData');
  initLog(join(dataDir, 'logs'));
  initSecrets(dataDir);
  const settings = loadSettings(dataDir);
  const sidecarDir = app.isPackaged ? join(process.resourcesPath, 'sidecar') : join(app.getAppPath(), 'sidecar');

  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media'));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media');

  const groq = createGroqStt(() => getSecret('groq'), settings.stt.groqModel);
  const local = createLocalStt(sidecarDir, settings.stt.localModel);
  const useGroq = () => settings.stt.provider === 'groq' && hasSecret('groq');
  const stt = () => (useGroq() ? { primary: groq, fallback: local } : { primary: local, fallback: null });
  const groqLlm = createGroqLlm(() => getSecret('groq'), settings.llm.groqModel);
  const ollama = createOllamaLlm(settings.llm.ollamaModel);
  const llm = () => {
    if (useGroq()) return { provider: groqLlm, timeoutMs: settings.llm.groqTimeoutMs };
    if (settings.llm.localCleanup === 'ollama') return { provider: ollama, timeoutMs: settings.llm.ollamaTimeoutMs };
    return { provider: null, timeoutMs: 0 };
  };
  // Préchauffage des modèles locaux pour que la première dictée ne paie pas le chargement.
  function warmLocal(): void {
    if (useGroq()) return;
    local.start().catch((err: Error) => log('stt.local.unavailable', { error: err.message }));
    if (settings.llm.localCleanup === 'ollama') {
      ollama.warm().catch((err: Error) => log('llm.ollama.unavailable', { error: err.message }));
    }
  }
  warmLocal();

  // Démarrage avec Windows : murmure tourne en permanence dans la zone de notification.
  function applyAutostart(): void {
    app.setLoginItemSettings(
      // --hidden : au démarrage de Windows, l'app reste discrète dans la zone de notification.
      app.isPackaged
        ? { openAtLogin: settings.launchAtStartup, name: 'murmure', args: ['--hidden'] }
        : { openAtLogin: settings.launchAtStartup, name: 'murmure', path: process.execPath, args: [app.getAppPath(), '--hidden'] },
    );
  }
  applyAutostart();

  pill = createPill();
  const pillPort: PillPort = {
    send: (channel: string, payload?: unknown) => pill?.webContents.send(channel, payload),
  };
  const history = createHistory(dataDir, settings.history.maxEntries);
  const historyChanged = () => historyWin?.webContents.send('history:changed');
  const dictation = createDictation({
    settings,
    pill: pillPort,
    stt,
    llm,
    onDictated: (d) => {
      lastText = d.text;
      if (settings.history.enabled) {
        history.add(d);
        historyChanged();
      }
      refreshTray();
    },
  });

  ipcMain.handle('history:list', () => ({ enabled: settings.history.enabled, entries: history.list() }));
  ipcMain.handle('history:copy', async (_e, id: string) => {
    const entry = history.list().find((e) => e.id === id);
    if (!entry) return false;
    await clipboard.writeText(entry.text);
    return true;
  });
  ipcMain.handle('history:remove', (_e, id: string) => {
    history.remove(id);
    historyChanged();
  });
  ipcMain.handle('history:clear', () => {
    history.clear();
    historyChanged();
  });
  ipcMain.handle('history:setEnabled', (_e, enabled: boolean) => update((s) => (s.history.enabled = enabled)));

  ipcMain.on('rec:done', (_e, wav: ArrayBuffer, meta: RecordingMeta) => {
    void dictation.onRecording(Buffer.from(wav), meta);
  });
  ipcMain.on('rec:error', (_e, message: string) => dictation.onRecordingError(message));
  onKeysChanged = () => refreshTray();
  ipcMain.handle('keys:pasteGroq', () => saveGroqKeyFromClipboard());
  ipcMain.handle('keys:save', (_e, name: SecretName, value: string) => {
    setSecret(name, value);
    log('keys.saved', { name, present: Boolean(value) });
    refreshTray();
    return true;
  });
  ipcMain.handle('keys:status', () => ({ groq: hasSecret('groq'), anthropic: hasSecret('anthropic') }));

  const stopHook = startHoldHook(settings.dictateKey, settings.minPressMs, dictation.onHold);

  function setProvider(provider: 'groq' | 'local'): void {
    settings.stt.provider = provider;
    saveSettings(dataDir, settings);
    warmLocal();
    refreshTray();
  }

  function update(change: (s: typeof settings) => void): void {
    change(settings);
    saveSettings(dataDir, settings);
    applyAutostart();
    warmLocal();
    refreshTray();
  }

  function refreshTray(): void {
    const groqReady = hasSecret('groq');
    tray?.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Maintenez Ctrl droit pour dicter', enabled: false },
        { label: 'Historique…', click: openHistoryWindow },
        { label: 'Copier la dernière dictée', enabled: Boolean(lastText), click: () => clipboard.writeText(lastText) },
        { type: 'separator' },
        {
          label: groqReady ? 'Moteur : Groq (gratuit, rapide)' : 'Moteur : Groq (clé manquante)',
          type: 'radio',
          checked: useGroq(),
          enabled: groqReady,
          click: () => setProvider('groq'),
        },
        { label: 'Moteur : local (hors ligne)', type: 'radio', checked: !useGroq(), click: () => setProvider('local') },
        {
          label: 'Nettoyage en local',
          submenu: [
            {
              label: 'IA locale (meilleur, ~4 s)',
              type: 'radio',
              checked: settings.llm.localCleanup === 'ollama',
              click: () => update((s) => (s.llm.localCleanup = 'ollama')),
            },
            {
              label: 'Règles simples (instantané)',
              type: 'radio',
              checked: settings.llm.localCleanup === 'rules',
              click: () => update((s) => (s.llm.localCleanup = 'rules')),
            },
          ],
        },
        {
          label: 'Langue',
          submenu: (
            [
              ['fr', 'Français seulement (le plus fiable)'],
              ['auto', 'Français ou anglais (détection)'],
              ['en', 'Anglais seulement'],
            ] as const
          ).map(([value, label]) => ({
            label,
            type: 'radio' as const,
            checked: settings.language === value,
            click: () => update((s) => (s.language = value)),
          })),
        },
        { label: 'Clé API Groq…', click: openKeysWindow },
        { type: 'separator' },
        {
          label: 'Lancer avec Windows',
          type: 'checkbox',
          checked: settings.launchAtStartup,
          click: (item) => update((s) => (s.launchAtStartup = item.checked)),
        },
        {
          label: 'Garder l’historique des dictées',
          type: 'checkbox',
          checked: settings.history.enabled,
          click: (item) => update((s) => (s.history.enabled = item.checked)),
        },
        { label: 'Ouvrir le dossier des réglages et des logs', click: () => void shell.openPath(dataDir) },
        { type: 'separator' },
        { label: 'Quitter', click: () => app.quit() },
      ]),
    );
  }

  tray = new Tray(trayIcon());
  tray.setToolTip('murmure');
  tray.on('click', openHistoryWindow); // clic gauche : historique ; clic droit : menu
  tray.setToolTip('murmure : clic pour l’historique, clic droit pour le menu');
  refreshTray();

  app.on('will-quit', () => {
    stopHook();
    local.stop();
  });
  log('app.ready', { version: app.getVersion(), stt: stt().primary.id, key: settings.dictateKey });
  // Lancée à la main (raccourci du bureau, menu Démarrer) : on montre la fenêtre principale.
  if (!process.argv.includes('--hidden')) openHistoryWindow();
});

// L'app vit dans la zone de notification : fermer une fenêtre ne la quitte pas.
app.on('window-all-closed', () => {});
