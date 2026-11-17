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

// Nettoyage par règles, instantané : sert en local sans IA et de filet si l'IA échoue.
// La virgule avant l'hésitation est gardée, celle qui la suit part avec elle.
const FILLERS = /[\s,]+(?:e+u+h+|heu+|hum+|bah|um+|uh+|erm+)(?:\s*,)?(?=[\s.!?;:]|$)/giu;
const REPEATED = /(?<!\p{L})([\p{L}']+)(?:\s+\1)+(?!\p{L})/giu;
const KEEP_DOUBLE = /^(nous|vous)$/i; // « nous nous sommes vus » est correct

export function basicClean(text: string): string {
  let t = ` ${text} `.replace(FILLERS, (match) => (match.startsWith(',') ? ', ' : ' '));
  t = t.replace(REPEATED, (match, word: string) => (KEEP_DOUBLE.test(word) ? match : word));
  t = t
    .replace(/\s+([,.])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/^[,;]\s*/, '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}
