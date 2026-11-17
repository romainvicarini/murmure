// Traitements purs du texte transcrit (testés dans test/text.test.ts).

// Phrases que Whisper invente sur du silence ou du bruit (apprises de ses données d'entraînement).
const PHANTOM_PHRASES = [
  /^sous-titr(es|age) (réalisés? )?(par|de) .*$/i,
  /^merci d'avoir regardé( cette vidéo)?\s*[.!]?$/i,
  /^merci\.?$/i,
  /^thank you( for watching)?\s*[.!]?$/i,
  /^thanks for watching\s*[.!]?$/i,
  /^\[?(musique|music|silence|applaudissements)\]?$/i,
  /^\.+$/,
];

export function stripPhantoms(text: string): string {
  const t = text.trim();
  return PHANTOM_PHRASES.some((re) => re.test(t)) ? '' : t;
}

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}
