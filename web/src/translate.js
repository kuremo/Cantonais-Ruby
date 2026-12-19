// Traduction mot à mot (hors ligne) : segmentation par plus long mot connu
// dans le dictionnaire chinois -> français embarqué (fr-dict.tsv).
let DICT = null;
const MAX_WORD = 4;
export const PALETTE_SIZE = 8;

export function setDictionary(tsv) {
  DICT = new Map();
  let i = 0;
  while (i < tsv.length) {
    let nl = tsv.indexOf("\n", i);
    if (nl < 0) nl = tsv.length;
    const tab = tsv.indexOf("\t", i);
    if (tab > i && tab < nl) DICT.set(tsv.slice(i, tab), tsv.slice(tab + 1, nl));
    i = nl + 1;
  }
  return DICT.size;
}

export const hasDictionary = () => !!DICT;
export const lookup = (w) => (DICT ? DICT.get(w) : undefined);

/**
 * Découpe une ligne de jetons (sortie de annotate) en mots et leur glose.
 * Ajoute à chaque jeton han `word` (index du mot) ; retourne
 * [{ start, end, text, gloss, color }]. La couleur est attribuée aux mots glosés, en boucle.
 */
export function segmentLine(tokens) {
  const words = [];
  let color = 0;
  let i = 0;
  while (i < tokens.length) {
    if (!tokens[i].han) { i++; continue; }
    let len = 1, gloss;
    for (let L = Math.min(MAX_WORD, tokens.length - i); L >= 1; L--) {
      let ok = true, text = "";
      for (let k = 0; k < L; k++) { if (!tokens[i + k].han) { ok = false; break; } text += tokens[i + k].ch; }
      if (!ok) continue;
      const g = lookup(text);
      if (g) { len = L; gloss = g; break; }
    }
    const text = tokens.slice(i, i + len).map((t) => t.ch).join("");
    const w = { start: i, end: i + len, text, gloss: gloss || null, color: gloss ? color++ % PALETTE_SIZE : -1 };
    for (let k = i; k < i + len; k++) tokens[k] = { ...tokens[k], word: words.length, color: w.color };
    words.push(w);
    i += len;
  }
  return words;
}

/** Applique la segmentation à toutes les lignes ; retourne { lines, words }. */
export function translateLines(lines) {
  if (!DICT) return { lines, words: lines.map(() => []) };
  const out = lines.map((t) => t.slice());
  const words = out.map((t) => segmentLine(t));
  return { lines: out, words };
}

export const COLORS_LIGHT = ["#d32f2f", "#1565c0", "#2e7d32", "#ef6c00", "#7b1fa2", "#00838f", "#c2185b", "#6d4c41"];
export const COLORS_DARK = ["#ff6e6e", "#64b5f6", "#81c784", "#ffb74d", "#ce93d8", "#4dd0e1", "#f48fb1", "#bcaaa4"];
