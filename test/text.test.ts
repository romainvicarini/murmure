import { describe, expect, it } from 'vitest';
import { countWords, stripPhantoms } from '../src/main/pipeline/text';

describe('stripPhantoms', () => {
  it.each([
    "Sous-titres réalisés par la communauté d'Amara.org",
    "Merci d'avoir regardé cette vidéo !",
    'Merci.',
    'Thank you for watching.',
    '[Musique]',
    '...',
  ])('supprime la phrase fantôme « %s »', (phrase) => {
    expect(stripPhantoms(phrase)).toBe('');
  });

  it('garde une vraie phrase qui contient « merci »', () => {
    expect(stripPhantoms('Merci pour ton retour, on se voit mardi.')).toBe('Merci pour ton retour, on se voit mardi.');
  });

  it('retire les espaces autour', () => {
    expect(stripPhantoms('  Bonjour  ')).toBe('Bonjour');
  });
});

describe('countWords', () => {
  it('compte les mots', () => {
    expect(countWords('la réunion est mardi')).toBe(4);
    expect(countWords('   ')).toBe(0);
  });
});
