import { annotate, applyOverrides } from "./annotate.js";
import { formatReading } from "./romanize.js";
import { toRubyHtml, toHtmlDocument, toPlainText, toDocx, toCanvas } from "./exporters.js";
import { copyRich, pasteText, saveFile, shareFile, toast, speak, stopSpeaking } from "./platform.js";
import { setDictionary, translateLines, hasDictionary } from "./translate.js";

const $ = (id) => document.getElementById(id);
const PREFIX = "jr."; // préfixe historique conservé pour garder les réglages après le renommage
const store = {
  get(k, d) { try { const v = localStorage.getItem(PREFIX + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch {} },
};

const state = {
  text: store.get("text", "月光光，照地堂\n我哋一齊唱歌啦"),
  mode: store.get("mode", "yale"),
  base: store.get("base", 26),
  ruby: store.get("ruby", 50),
  line: store.get("line", 190),
  dark: store.get("dark", matchMedia("(prefers-color-scheme: dark)").matches),
  marks: store.get("marks", true),
  tones: store.get("tones", false),
  translate: store.get("translate", true),
  colors: store.get("colors", true),
  rate: store.get("rate", 90),
  overrides: store.get("overrides", {}), // "li:ti" -> { ch, r }
  lines: [],
};

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

let lastWords = [];
function currentView() {
  const { lines, words } = translateLines(currentLines());
  lastWords = words;
  return { lines, words };
}

function currentLines() {
  const ov = {};
  for (const [k, v] of Object.entries(state.overrides)) {
    const [li, ti] = k.split(":").map(Number);
    const t = state.lines[li]?.[ti];
    if (t && t.ch === v.ch && t.candidates.includes(v.r)) ov[k] = v.r;
  }
  return applyOverrides(state.lines, ov);
}

function render() {
  const { lines, words } = currentView();
  const out = lines
    .map((tokens, li) => {
      if (!tokens.length) return `<p class="empty"></p>`;
      const gl = (words[li] || []).filter((w) => w.gloss);
      const gloss = gl.length
        ? `<div class="gloss">${gl.map((w) => `<span class="c${w.color}">${esc(w.gloss)}</span>`).join('<span class="sep"> · </span>')}</div>`
        : "";
      const hasHan = tokens.some((t) => t.han);
      return (
        `<div class="line">` +
        (hasHan ? `<button class="spk" data-li="${li}" aria-label="Écouter la ligne">🔊</button>` : "") +
        "<p>" +
        tokens
          .map((t, ti) => {
            if (!t.reading) return t.ch === " " ? "&nbsp;" : esc(t.ch);
            const tone = t.reading.slice(-1);
            const cls = ["t" + tone];
            if (t.color >= 0) cls.push("c" + t.color);
            if (t.candidates.length > 1) cls.push("poly");
            if (t.overridden) cls.push("over");
            return `<ruby class="${cls.join(" ")}" data-k="${li}:${ti}"><span class="b">${esc(t.ch)}</span><rt>${esc(formatReading(t.reading, state.mode))}</rt></ruby>`;
          })
          .join("") +
        "</p></div>" +
        gloss
      );
    })
    .join("");
  $("output").innerHTML = out || `<p class="hint">Le texte annoté s'affichera ici.</p>`;
}

function reannotate() {
  state.lines = annotate(state.text);
  render();
}

function applySettings() {
  const r = document.documentElement.style;
  r.setProperty("--base", state.base + "px");
  r.setProperty("--ruby", state.ruby / 100);
  r.setProperty("--lh", state.line / 100);
  document.body.classList.toggle("dark", state.dark);
  document.body.classList.toggle("marks", state.marks);
  document.body.classList.toggle("tones", state.tones);
  document.body.classList.toggle("translate", state.translate);
  document.body.classList.toggle("colors", state.colors);
  $("vRate").textContent = state.rate + " %";
  $("modeYale").classList.toggle("on", state.mode === "yale");
  $("modeJp").classList.toggle("on", state.mode === "jyutping");
  $("vBase").textContent = state.base + " px";
  $("vRuby").textContent = state.ruby + " %";
  $("vLine").textContent = (state.line / 100).toFixed(1);
  for (const k of ["base", "ruby", "line", "dark", "marks", "tones", "mode", "translate", "colors", "rate"]) store.set(k, state[k]);
}

function exportOpts() {
  return {
    mode: state.mode, baseSize: Math.round(state.base * 0.75), rubyRatio: state.ruby / 100, dark: state.dark,
    translate: state.translate && hasDictionary(), colors: state.colors && hasDictionary(), words: lastWords,
  };
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

// --- Saisie -----------------------------------------------------------------
let timer;
$("input").value = state.text;
$("input").addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    state.text = $("input").value;
    store.set("text", state.text);
    reannotate();
  }, 150);
});
$("btnPaste").onclick = async () => {
  const t = await pasteText();
  if (t == null) { toast("Appui long dans la zone de texte → Coller"); $("input").focus(); return; }
  $("input").value = t;
  $("input").dispatchEvent(new Event("input"));
};
$("btnClear").onclick = () => {
  $("input").value = "";
  state.overrides = {};
  store.set("overrides", {});
  $("input").dispatchEvent(new Event("input"));
  $("input").focus();
};
$("btnSing").onclick = () => { document.body.classList.add("sing"); $("btnExitSing").hidden = false; scrollTo(0, 0); };
$("btnExitSing").onclick = () => { document.body.classList.remove("sing"); $("btnExitSing").hidden = true; };

// --- Mode / réglages ----------------------------------------------------------
$("modeYale").onclick = () => { state.mode = "yale"; applySettings(); render(); };
$("modeJp").onclick = () => { state.mode = "jyutping"; applySettings(); render(); };
$("btnSettings").onclick = () => $("settings").showModal();
const bindRange = (id, key) => {
  $(id).value = state[key];
  $(id).addEventListener("input", (e) => { state[key] = Number(e.target.value); applySettings(); });
};
bindRange("sBase", "base");
bindRange("sRuby", "ruby");
bindRange("sLine", "line");
const bindCheck = (id, key) => {
  $(id).checked = state[key];
  $(id).addEventListener("change", (e) => { state[key] = e.target.checked; applySettings(); });
};
bindCheck("sDark", "dark");
bindCheck("sMarks", "marks");
bindCheck("sToneColor", "tones");
bindCheck("sTranslate", "translate");
bindCheck("sColors", "colors");
bindRange("sRate", "rate");

// --- Prononciation (synthèse vocale cantonais de Hong Kong) ---------------------
let speakingLi = null;
$("output").addEventListener("click", (e) => {
  const b = e.target.closest("button.spk");
  if (!b) return;
  e.stopPropagation();
  const li = Number(b.dataset.li);
  if (speakingLi === li) { stopSpeaking(); speakingLi = null; return; }
  speakingLi = li;
  const text = state.lines[li].map((t) => t.ch).join("");
  speak(text, state.rate / 100, () => { speakingLi = null; });
}, true);

// --- Choix des polyphones -------------------------------------------------------
let pickKey = null;
let pickChar = "";
$("pickSpeak").addEventListener("click", (e) => { e.preventDefault(); speak(pickChar, state.rate / 100); });
$("output").addEventListener("click", (e) => {
  const rb = e.target.closest("ruby.poly");
  if (!rb) return;
  pickKey = rb.dataset.k;
  const [li, ti] = pickKey.split(":").map(Number);
  const tok = currentLines()[li][ti];
  $("pickTitle").textContent = `${tok.ch} — choisir la lecture`;
  pickChar = tok.ch;
  $("pickList").innerHTML = tok.candidates
    .map((c, i) => `<button value="pick" data-r="${c}" class="${c === tok.reading ? "cur" : ""}">${esc(formatReading(c, "yale"))}<small>${c}${i === 0 ? " · auto" : ""}</small></button>`)
    .join("");
  $("picker").showModal();
});
$("pickList").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-r]");
  if (!b) return;
  const [li, ti] = pickKey.split(":").map(Number);
  state.overrides[pickKey] = { ch: state.lines[li][ti].ch, r: b.dataset.r };
  store.set("overrides", state.overrides);
  render();
});
$("pickReset").addEventListener("click", () => {
  delete state.overrides[pickKey];
  store.set("overrides", state.overrides);
  render();
});

// --- Exports -------------------------------------------------------------------
const nonEmpty = () => {
  if (!state.text.trim()) { toast("Rien à exporter"); return false; }
  return true;
};
$("btnWord").onclick = async () => {
  if (!nonEmpty()) return;
  const { lines, words } = currentView();
  const opts = exportOpts();
  const html = `<html><head><meta charset="utf-8"></head><body>${toRubyHtml(lines, opts)}</body></html>`;
  const ok = await copyRich(html, toPlainText(lines, state.mode, opts.translate ? words : null));
  toast(ok ? "Copié ! Colle dans Word (si les rubis sautent, utilise .docx)" : "Copie impossible : utilise l'export .docx");
};
const docxBytes = () => { const v = currentView(); return toDocx(v.lines, exportOpts()); };
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
$("btnDocx").onclick = () => { if (nonEmpty()) saveFile(docxBytes(), `cantonaisruby-${stamp()}.docx`, DOCX); };
$("btnShare").onclick = () => { if (nonEmpty()) shareFile(docxBytes(), `cantonaisruby-${stamp()}.docx`, DOCX); };
$("btnHtml").onclick = () => {
  if (!nonEmpty()) return;
  const bytes = new TextEncoder().encode(toHtmlDocument(currentView().lines, exportOpts()));
  saveFile(bytes, `cantonaisruby-${stamp()}.html`, "text/html");
};
$("btnPng").onclick = async () => {
  if (!nonEmpty()) return;
  await document.fonts?.ready;
  const v = currentView();
  const canvas = toCanvas(v.lines, exportOpts());
  const b64 = canvas.toDataURL("image/png").split(",")[1];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  saveFile(bytes, `cantonaisruby-${stamp()}.png`, "image/png");
};

if (window.AndroidBridge?.checkUpdate) {
  $("btnUpdate").hidden = false;
  $("btnUpdate").onclick = () => window.AndroidBridge.checkUpdate();
  $("appVersion").textContent = "Version " + window.AndroidBridge.version();
}

// --- Démarrage -----------------------------------------------------------------
applySettings();
reannotate();
fetch("fr-dict.tsv")
  .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
  .then((t) => { setDictionary(t); render(); })
  .catch(() => toast("Dictionnaire français indisponible"));
if ("serviceWorker" in navigator && location.protocol === "https:" && !window.AndroidBridge) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
