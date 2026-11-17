import { describe, expect, it } from 'vitest';
import { HoldDetector } from '../src/main/hotkeys/hold';

function detector(minPressMs = 350) {
  let t = 0;
  const d = new HoldDetector(minPressMs, () => t);
  return { d, at: (ms: number) => (t = ms) };
}

describe('HoldDetector', () => {
  it('démarre à l’appui et s’arrête au relâchement', () => {
    const { d, at } = detector();
    expect(d.keyDown('dictate')).toEqual({ type: 'start' });
    at(1200);
    expect(d.keyUp('dictate')).toEqual({ type: 'stop', heldMs: 1200 });
  });

  it('ignore la répétition automatique du clavier', () => {
    const { d } = detector();
    d.keyDown('dictate');
    expect(d.keyDown('dictate')).toBeNull();
    expect(d.keyDown('dictate')).toBeNull();
  });

  it('annule un appui trop court', () => {
    const { d, at } = detector();
    d.keyDown('dictate');
    at(200);
    expect(d.keyUp('dictate')).toEqual({ type: 'cancel', reason: 'too-short' });
  });

  it('annule si une autre touche est pressée (Ctrl+C) et ne renvoie rien au relâchement', () => {
    const { d, at } = detector();
    d.keyDown('dictate');
    expect(d.keyDown('other')).toEqual({ type: 'cancel', reason: 'other-key' });
    at(2000);
    expect(d.keyUp('dictate')).toBeNull();
  });

  it('annule avec Échap', () => {
    const { d } = detector();
    d.keyDown('dictate');
    expect(d.keyDown('escape')).toEqual({ type: 'cancel', reason: 'escape' });
  });

  it('annule sur Ctrl+clic', () => {
    const { d } = detector();
    d.keyDown('dictate');
    expect(d.mouseDown()).toEqual({ type: 'cancel', reason: 'mouse' });
  });

  it('ne réagit pas aux touches quand rien n’est maintenu', () => {
    const { d } = detector();
    expect(d.keyDown('other')).toBeNull();
    expect(d.keyDown('escape')).toBeNull();
    expect(d.mouseDown()).toBeNull();
    expect(d.keyUp('dictate')).toBeNull();
  });

  it('repart proprement après une annulation', () => {
    const { d, at } = detector();
    d.keyDown('dictate');
    d.keyDown('other');
    d.keyUp('dictate');
    at(5000);
    expect(d.keyDown('dictate')).toEqual({ type: 'start' });
    at(6000);
    expect(d.keyUp('dictate')).toEqual({ type: 'stop', heldMs: 1000 });
  });
});
