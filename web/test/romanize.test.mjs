import assert from "node:assert/strict";
import { jyutpingSyllableToYale as y } from "../src/romanize.js";
const cases = {
  lau4: "làuh", fei1: "fēi", nei5: "néih", sik6: "sihk", m4: "m̀h", ng5: "ńgh", ng4: "ǹgh",
  jyu4: "yùh", syu1: "syū", ceoi4: "chèuih", ceon1: "chēun", hoeng1: "hēung", jyun4: "yùhn",
  tung4: "tùhng", hok6: "hohk", gwong2: "gwóng", maa1: "mā", gaai3: "gaai", zo2: "jó",
  ge3: "ge", hai6: "haih", ngo5: "ngóh", keoi5: "kéuih", jat1: "yāt", zyu6: "jyuh",
  cyun4: "chyùhn", aa3: "a", baak6: "baahk", sing4: "sìhng", hoeng6: "heuhng", gaa3: "ga", m1: "m̄",
};
let ok = 0;
for (const [k, v] of Object.entries(cases)) { assert.equal(y(k), v.normalize("NFC"), k); ok++; }
console.log(`romanize: ${ok} cas OK`);
