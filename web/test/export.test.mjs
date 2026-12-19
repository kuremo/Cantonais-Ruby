import assert from "node:assert/strict";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { setDictionary, translateLines } from "../src/translate.js";
import { annotate } from "../src/annotate.js";
import { toDocx, toHtmlDocument, toPlainText } from "../src/exporters.js";

const lines = annotate("月光光，照地堂\n\n我哋一齊唱歌啦 ABC\n我爱你");
assert.equal(lines.length, 4);
assert.equal(lines[0][0].reading, "jyut6");
assert.equal(lines[1].length, 0);
assert.ok(lines[2].some((t) => t.ch === "哋" && t.reading === "dei6"));
assert.equal(lines[3][1].reading, "oi3"); // simplifié

const n = setDictionary(readFileSync(new URL("../src/fr-dict.tsv", import.meta.url), "utf8"));
assert.ok(n > 100000, "dictionnaire chargé");
const { lines: tl, words } = translateLines(lines);
const w2 = words[2].map((w) => w.text);
assert.deepEqual(w2.slice(0, 4), ["我哋", "一齊", "唱歌", "啦"], w2.join("|"));
assert.equal(words[0][0].text, "月光");
assert.ok(tl[2][0].color >= 0 && tl[2][0].color === tl[2][1].color);
const opts = { mode: "yale", baseSize: 20, rubyRatio: 0.5, translate: true, colors: true, words };
const docx = toDocx(tl, opts);
assert.equal(docx[0], 0x50); assert.equal(docx[1], 0x4b);
const plain = toPlainText(lines, "yale");
assert.ok(plain.startsWith("月(yuht)光(gwōng)"), plain);
mkdirSync("test-out", { recursive: true });
writeFileSync("test-out/sample.docx", docx);
writeFileSync("test-out/sample.html", toHtmlDocument(tl, opts));
console.log("export: OK —", plain.split("\n")[0]);
console.log(toPlainText(tl, "yale", words));
