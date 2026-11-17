import { describe, expect, it } from 'vitest';
import { basicClean, countWords, stripPhantoms } from '../src/main/pipeline/text';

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

describe('basicClean', () => {
  it.each([
    ['euh bonjour bonjour à tous', 'Bonjour à tous'],
    ['donc euh, la réunion, euh, c’est mardi', 'Donc la réunion, c’est mardi'],
    ['um I think uh we should go', 'I think we should go'],
    ['nous nous sommes vus hier', 'Nous nous sommes vus hier'],
    ['la la réunion réunion est demain', 'La réunion est demain'],
    ['quelle heure est-il', 'Quelle heure est-il'],
  ])('« %s » → « %s »', (input, expected) => {
    expect(basicClean(input)).toBe(expected);
  });
});

describe('countWords', () => {
  it('compte les mots', () => {
    expect(countWords('la réunion est mardi')).toBe(4);
    expect(countWords('   ')).toBe(0);
  });
});
