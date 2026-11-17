import { uIOhook, UiohookKey } from 'uiohook-napi';
import { type HoldEvent, HoldDetector } from './hold';

// Branche le hook clavier global (appui ET relâchement) sur le détecteur de maintien.
export function startHoldHook(keyName: string, minPressMs: number, onEvent: (e: HoldEvent) => void): () => void {
  const dictateCode = (UiohookKey as Record<string, number>)[keyName];
  if (dictateCode === undefined) throw new Error(`Touche inconnue : ${keyName}`);
  const detector = new HoldDetector(minPressMs);

  const emit = (e: HoldEvent | null) => {
    if (e) onEvent(e);
  };
  uIOhook.on('keydown', (e) => {
    const kind = e.keycode === dictateCode ? 'dictate' : e.keycode === UiohookKey.Escape ? 'escape' : 'other';
    emit(detector.keyDown(kind));
  });
  uIOhook.on('keyup', (e) => emit(detector.keyUp(e.keycode === dictateCode ? 'dictate' : 'other')));
  uIOhook.on('mousedown', () => emit(detector.mouseDown()));
  uIOhook.start();

  return () => {
    uIOhook.removeAllListeners();
    uIOhook.stop();
  };
}
