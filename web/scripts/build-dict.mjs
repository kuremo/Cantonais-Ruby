// Construit le dictionnaire chinois -> français compact embarqué (src/fr-dict.tsv).
// Sources (voir data-src/README.md) :
//   - YFDICT (cantonais-français, cantonais.org), CC BY-SA 3.0
//   - French CEDICT (CFDICT conservé + ajouts relus), CC BY-SA 3.0 / 4.0
//   - src/fr-overrides.tsv : gloses courtes faites main pour les mots grammaticaux cantonais
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const MAX_LEN = 26;
const clean = (s) =>
  s
    .replace(/\((?:expr\.(?: idiom\.)?|fam\.|très fam\.|vulg\.|litt\.|soutenu|fig\.|arch\.|vieilli|orig\.|n\.[mf]\.?|lit\.)\)\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();

function shortGloss(senses) {
  const out = [];
  for (let s of senses) {
    s = clean(s);
    if (!s || /^\(?(nom de famille|variante|classificateur|radical|\d+e radical)/i.test(s) || /radical$/.test(s)) continue;
    s = s.split(/\s*;\s*/)[0];
    if (out.includes(s)) continue;
    if (out.length && (out.join(" / ") + " / " + s).length > MAX_LEN) break;
    out.push(s);
    if (out.length === 2) break;
  }
  return out.join(" / ");
}

const dict = new Map(); // mot -> { gloss, rank }
const shortParen = (g) => g.replace(/\(([^()]{16,})\)/g, (_, inner) => "(" + inner.split(/\s+/)[0] + ")");
const put = (word, gloss, rank) => {
  if (!word || !gloss || /[,，。a-zA-Z0-9·]/.test(word) || [...word].length > 4) return;
  if (rank > 0 && gloss.startsWith("(")) rank += 3;
  gloss = shortParen(gloss);
  const cur = dict.get(word);
  if (!cur || rank < cur.rank) dict.set(word, { gloss, rank });
};

// 1) French CEDICT
const csv = gunzipSync(readFileSync("data-src/french-cedict.csv.gz")).toString("utf8");
function* csvRows(text) {
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); yield row; row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); yield row; }
}
let first = true;
for (const [trad, simp, pinyin, translation, status] of csvRows(csv)) {
  if (first) { first = false; continue; }
  const proper = /^[A-Z]/.test(pinyin || "");
  const rank = (status === "retained_cfdict_source" ? 10 : 30) + (proper ? 50 : 0);
  const g = shortGloss((translation || "").split(/\n|\//));
  put(trad, g, rank);
  put(simp, g, rank + 1);
}

// 2) YFDICT (cantonais) : prioritaire pour les mots de 2 caractères ou plus, secours pour les caractères seuls
for (const line of readFileSync("data-src/yfdict.txt", "utf8").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const m = /^(\S+) (\S+) \[[^\]]*\] \{[^}]*\} \/(.*)\/\s*$/.exec(line);
  if (!m) continue;
  const g = shortGloss(m[3].split("/").filter((s) => !s.startsWith("(syn.)")));
  const rank = [...m[1]].length > 1 ? 5 : 20;
  put(m[1], g, rank);
  put(m[2], g, rank + 1);
}

// 3) Gloses faites main (priorité maximale)
for (const line of readFileSync("src/fr-overrides.tsv", "utf8").split("\n")) {
  if (!line.trim() || line.startsWith("#")) continue;
  const [w, g] = line.split("\t");
  put(w.trim(), g.trim(), 0);
}

const lines = [...dict].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([w, { gloss }]) => `${w}\t${gloss}`);
writeFileSync("src/fr-dict.tsv", lines.join("\n") + "\n");
console.log(`fr-dict.tsv : ${lines.length} entrées, ${(Buffer.byteLength(lines.join("\n")) / 1e6).toFixed(1)} Mo`);
