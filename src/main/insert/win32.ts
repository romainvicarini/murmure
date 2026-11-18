import { basename } from 'node:path';
import koffi from 'koffi';

// Accès direct à user32/advapi32 : envoi de touches, appli au premier plan, détection admin.
const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const advapi32 = koffi.load('advapi32.dll');

const MOUSEINPUT = koffi.struct('MOUSEINPUT', {
  dx: 'long', dy: 'long', mouseData: 'uint32', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t',
});
const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
  wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t',
});
const HARDWAREINPUT = koffi.struct('HARDWAREINPUT', { uMsg: 'uint32', wParamL: 'uint16', wParamH: 'uint16' });
const INPUT_U = koffi.union('INPUT_U', { mi: MOUSEINPUT, ki: KEYBDINPUT, hi: HARDWAREINPUT });
const INPUT = koffi.struct('INPUT', { type: 'uint32', u: INPUT_U });
const INPUT_SIZE = koffi.sizeof(INPUT); // 40 octets en x64

const SendInput = user32.func('uint32 __stdcall SendInput(uint32 n, INPUT *inputs, int cb)');
const GetForegroundWindow = user32.func('void *__stdcall GetForegroundWindow()');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(void *hWnd, _Out_ uint32 *pid)');
const OpenProcess = kernel32.func('void *__stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void *h)');
const QueryFullProcessImageNameW = kernel32.func(
  'bool __stdcall QueryFullProcessImageNameW(void *h, uint32 flags, _Out_ uint16 *buf, _Inout_ uint32 *size)',
);
const OpenProcessToken = advapi32.func('bool __stdcall OpenProcessToken(void *h, uint32 access, _Out_ void **token)');
const GetTokenInformation = advapi32.func(
  'bool __stdcall GetTokenInformation(void *token, int cls, _Out_ uint32 *info, uint32 len, _Out_ uint32 *ret)',
);

const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
const GUITHREADINFO = koffi.struct('GUITHREADINFO', {
  cbSize: 'uint32', flags: 'uint32', hwndActive: 'void *', hwndFocus: 'void *', hwndCapture: 'void *',
  hwndMenuOwner: 'void *', hwndMoveSize: 'void *', hwndCaret: 'void *', rcCaret: RECT,
});
const GetGUIThreadInfo = user32.func('bool __stdcall GetGUIThreadInfo(uint32 thread, _Inout_ GUITHREADINFO *info)');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(void *hWnd, _Out_ uint16 *buf, int max)');

const INPUT_KEYBOARD = 1;
const KEYEVENTF_KEYUP = 0x0002;
const KEYEVENTF_UNICODE = 0x0004;
const VK_CONTROL = 0x11;
const VK_RETURN = 0x0d;
const VK_BACK = 0x08;
const VK_V = 0x56;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const TOKEN_QUERY = 0x0008;
const TOKEN_ELEVATION = 20;

type KeyInput = { type: number; u: { ki: { wVk: number; wScan: number; dwFlags: number; time: number; dwExtraInfo: number } } };

function key(vk: number, up: boolean): KeyInput {
  return { type: INPUT_KEYBOARD, u: { ki: { wVk: vk, wScan: 0, dwFlags: up ? KEYEVENTF_KEYUP : 0, time: 0, dwExtraInfo: 0 } } };
}

function unicode(code: number, up: boolean): KeyInput {
  const flags = KEYEVENTF_UNICODE | (up ? KEYEVENTF_KEYUP : 0);
  return { type: INPUT_KEYBOARD, u: { ki: { wVk: 0, wScan: code, dwFlags: flags, time: 0, dwExtraInfo: 0 } } };
}

function send(inputs: KeyInput[]): number {
  let sent = 0;
  for (let i = 0; i < inputs.length; i += 200) {
    const chunk = inputs.slice(i, i + 200);
    sent += SendInput(chunk.length, chunk, INPUT_SIZE) as number;
  }
  return sent;
}

export function sendPaste(): boolean {
  const inputs = [key(VK_CONTROL, false), key(VK_V, false), key(VK_V, true), key(VK_CONTROL, true)];
  return send(inputs) === inputs.length;
}

export function sendBackspaces(count: number): boolean {
  const inputs: KeyInput[] = [];
  for (let i = 0; i < count; i++) inputs.push(key(VK_BACK, false), key(VK_BACK, true));
  return send(inputs) === inputs.length;
}

// Frappe caractère par caractère (repli quand le collage n'est pas possible).
export function typeText(text: string): boolean {
  const inputs: KeyInput[] = [];
  for (const ch of text.replace(/\r\n/g, '\n')) {
    if (ch === '\n') {
      inputs.push(key(VK_RETURN, false), key(VK_RETURN, true));
      continue;
    }
    for (let i = 0; i < ch.length; i++) {
      const code = ch.charCodeAt(i);
      inputs.push(unicode(code, false), unicode(code, true));
    }
  }
  return send(inputs) === inputs.length;
}

export interface ForegroundApp {
  pid: number;
  exe: string;       // en minuscules, ex. 'slack.exe' ; '' si inconnu
  elevated: boolean; // fenêtre lancée en administrateur : on ne peut ni y coller ni y taper
  textTarget: boolean; // false : bureau, barre des tâches ou aucun contrôle actif, coller ne mènerait nulle part
}

// Fenêtres du shell où un collage n'atterrit jamais dans un texte.
const NO_TEXT_CLASSES = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd']);

function className(hwnd: unknown): string {
  const buf = new Uint16Array(256);
  const n = GetClassNameW(hwnd, buf, buf.length) as number;
  return String.fromCharCode(...buf.subarray(0, n));
}

// Heuristique sans UI Automation : on ne sait pas toujours s'il y a un vrai champ texte
// (Chrome, Electron dessinent leur propre curseur), mais on écarte les cas sûrs.
function hasTextTarget(hwnd: unknown, thread: number): boolean {
  if (!hwnd || NO_TEXT_CLASSES.has(className(hwnd))) return false;
  const info = { cbSize: koffi.sizeof(GUITHREADINFO), flags: 0, hwndActive: null, hwndFocus: null, hwndCapture: null,
    hwndMenuOwner: null, hwndMoveSize: null, hwndCaret: null, rcCaret: { left: 0, top: 0, right: 0, bottom: 0 } };
  if (!GetGUIThreadInfo(thread, info)) return true; // dans le doute, on tente le collage
  return info.hwndFocus !== null;
}

export function foregroundApp(): ForegroundApp {
  const hwnd = GetForegroundWindow();
  const pid = [0];
  const thread = GetWindowThreadProcessId(hwnd, pid) as number;
  const textTarget = hasTextTarget(hwnd, thread);
  const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid[0]!);
  if (!h) return { pid: pid[0]!, exe: '', elevated: false, textTarget };
  try {
    const buf = new Uint16Array(1024);
    const size = [buf.length];
    const exe = QueryFullProcessImageNameW(h, 0, buf, size)
      ? basename(String.fromCharCode(...buf.subarray(0, size[0]))).toLowerCase()
      : '';
    return { pid: pid[0]!, exe, elevated: isElevated(h), textTarget };
  } finally {
    CloseHandle(h);
  }
}

function isElevated(processHandle: unknown): boolean {
  const token: unknown[] = [null];
  // un processus élevé refuse l'ouverture de son jeton à un processus non élevé
  if (!OpenProcessToken(processHandle, TOKEN_QUERY, token)) return true;
  try {
    const info = [0];
    const ret = [0];
    return GetTokenInformation(token[0], TOKEN_ELEVATION, info, 4, ret) ? info[0] !== 0 : false;
  } finally {
    CloseHandle(token[0]);
  }
}
