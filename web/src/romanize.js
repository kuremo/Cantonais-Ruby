// Conversion Jyutping -> Yale (avec diacritiques tonaux).
// Référence : système Yale cantonais (Parker Po-fei Huang & Gerard P. Kok, 1958).
//  ton 1 : macron (ā)          ton 4 : grave + h (àh)
//  ton 2 : aigu (á)            ton 5 : aigu + h (áh)
//  ton 3 : sans marque (a)     ton 6 : sans marque + h (ah)

const INITIALS = ["ng", "gw", "kw", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "w", "z", "c", "s", "j"];
const INITIAL_MAP = { z: "j", c: "ch", j: "y" };
const MARK = { 1: "\u0304", 2: "\u0301", 4: "\u0300", 5: "\u0301" };
const VOWELS = "aeiou";

/** Convertit une syllabe Jyutping (ex. "lau4") en Yale accentué (ex. "làuh"). */
export function jyutpingSyllableToYale(syl) {
  const m = /^([a-z]+)([1-6])$/.exec(syl.trim().toLowerCase());
  if (!m) return syl;
  let [, body, toneStr] = m;
  const tone = Number(toneStr);

  // Syllabes nasales seules : m, ng
  if (body === "m" || body === "ng") {
    let s = body[0] + (MARK[tone] || "") + body.slice(1);
    if (tone >= 4) s += "h";
    return s.normalize("NFC");
  }

  let initial = "";
  for (const i of INITIALS) {
    if (body.startsWith(i) && body.length > i.length) { initial = i; break; }
  }
  let final = body.slice(initial.length);
  let yInitial = INITIAL_MAP[initial] ?? initial;

  // Finales
  final = final.replace(/^eoi/, "eui").replace(/^eo/, "eu").replace(/^oe/, "eu");
  if (final === "aa") final = "a"; // "aa" seul s'écrit "a" en Yale (maa1 -> mā)
  if (yInitial === "y" && final.startsWith("yu")) yInitial = ""; // jyu -> yu

  // Noyau vocalique : voyelles (y compris "yu") puis consonnes finales
  const cm = /^(y?[aeiou]*)(.*)$/.exec(final);
  let vowels = cm[1], coda = cm[2];
  // position de la diacritique : première vraie voyelle
  let idx = 0;
  while (idx < vowels.length && !VOWELS.includes(vowels[idx])) idx++;
  if (MARK[tone] && idx < vowels.length) {
    vowels = vowels.slice(0, idx + 1) + MARK[tone] + vowels.slice(idx + 1);
  }
  if (tone >= 4) vowels += "h";
  return (yInitial + vowels + coda).normalize("NFC");
}

/** Convertit une lecture (éventuellement plusieurs syllabes séparées par des espaces). */
export function toYale(reading) {
  if (!reading) return reading;
  return reading.split(/\s+/).map(jyutpingSyllableToYale).join(" ");
}

export function formatReading(reading, mode) {
  if (!reading) return "";
  return mode === "jyutping" ? reading : toYale(reading);
}
