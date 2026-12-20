import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setDictionary, translateLines } from "../src/translate.js";
import { annotate } from "../src/annotate.js";
import { parseVideoId } from "../src/youtube.js";

const lines = annotate("月光光，照地堂\n\n我哋一齊唱歌啦 ABC\n我爱你");
assert.equal(lines.length, 4);
assert.equal(lines[0][0].reading, "jyut6");
assert.equal(lines[1].length, 0);
assert.ok(lines[2].some((t) => t.ch === "哋" && t.reading === "dei6"));
assert.equal(lines[3][1].reading, "oi3"); // simplifié

const n = setDictionary(readFileSync(new URL("../src/fr-dict.tsv", import.meta.url), "utf8"));
assert.ok(n > 100000, "dictionnaire chargé");
const { lines: tl, words } = translateLines(lines);
assert.deepEqual(words[2].map((w) => w.text).slice(0, 4), ["我哋", "一齊", "唱歌", "啦"]);
assert.equal(words[0][0].text, "月光");
assert.ok(tl[2][0].color >= 0 && tl[2][0].color === tl[2][1].color);
console.log("traduction : " + words[2].map((w) => `${w.text}=${w.gloss}`).join(" · "));

for (const [u, id] of [
  ["https://youtu.be/RsDXsGIst-s?si=mrTuQ", "RsDXsGIst-s"],
  ["https://www.youtube.com/watch?v=4wuWJ7GAc2s&t=30", "4wuWJ7GAc2s"],
  ["https://m.youtube.com/shorts/AbCdEfGhIjK", "AbCdEfGhIjK"],
  ["https://music.youtube.com/watch?v=4wuWJ7GAc2s&list=x", "4wuWJ7GAc2s"],
  ["4wuWJ7GAc2s", "4wuWJ7GAc2s"],
  ["pas un lien", null],
]) assert.equal(parseVideoId(u), id, u);
console.log("youtube : liens OK");
