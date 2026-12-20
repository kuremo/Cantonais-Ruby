import { annotate, applyOverrides } from "./annotate.js";
import { formatReading } from "./romanize.js";
import { pasteText, saveFile, toast, speak, stopSpeaking } from "./platform.js";
import { setDictionary, translateLines } from "./translate.js";
import * as db from "./db.js";
import { parseVideoId, mountPlayer } from "./youtube.js";

const $ = (id) => document.getElementById(id);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const PREFIX = "jr."; // préfixe historique conservé pour garder les réglages
const store = {
  get(k, d) { try { const v = localStorage.getItem(PREFIX + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch {} },
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const state = {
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
  tab: store.get("tab", "ruby"),
  folderId: store.get("folderId", null), // dossier affiché à l'accueil
  doc: null, // fichier ouvert
  lines: [],
};

// ============================ Dialogues utilitaires ============================
function ask(title, value = "") {
  return new Promise((resolve) => {
    $("promptTitle").textContent = title;
    $("promptInput").value = value;
    const d = $("prompt");
    d.onclose = () => resolve(d.returnValue === "ok" ? $("promptInput").value.trim() : null);
    d.returnValue = "";
    d.showModal();
    setTimeout(() => $("promptInput").select(), 50);
  });
}
$("promptInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("prompt").close("ok"); } });

/** Menu d'actions : items [{ label, value, danger }] -> value choisie (ou null). */
function menu(title, items) {
  return new Promise((resolve) => {
    $("menuTitle").textContent = title;
    $("menuList").innerHTML = items
      .map((it, i) => `<button value="${i}" class="${it.danger ? "danger" : ""} ${it.cur ? "cur" : ""}" style="padding-left:${12 + (it.indent || 0) * 18}px">${esc(it.label)}</button>`)
      .join("");
    const d = $("menu");
    d.returnValue = "";
    d.onclose = () => { const i = Number(d.returnValue); resolve(Number.isInteger(i) && d.returnValue !== "" && items[i] ? items[i].value : null); };
    d.showModal();
  });
}

// ============================ Accueil (fichiers / dossiers) ============================
let items = [];
const byId = (id) => items.find((x) => x.id === id);
const children = (pid) => items.filter((x) => (x.parentId ?? null) === pid);
const fmtDate = (t) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

async function refreshItems() { items = await db.all(); }

function renderHome() {
  if (state.folderId && !byId(state.folderId)) state.folderId = null;
  // Fil d'Ariane
  const path = [];
  for (let f = byId(state.folderId); f; f = byId(f.parentId)) path.unshift(f);
  $("crumbs").innerHTML =
    `<button data-folder="">🏠 Accueil</button>` +
    path.map((f) => `<span>›</span><button data-folder="${f.id}">${esc(f.name)}</button>`).join("");
  const kids = children(state.folderId);
  const folders = kids.filter((x) => x.type === "folder").sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const files = kids.filter((x) => x.type === "file").sort((a, b) => b.updatedAt - a.updatedAt);
  $("folderGrid").innerHTML = folders
    .map((f) => {
      const n = children(f.id).length;
      const bg = f.image ? `style="background-image:url('${f.image}')"` : "";
      return `<div class="card" data-open-folder="${f.id}">
        <div class="cardimg ${f.image ? "" : "noimg"}" ${bg}>${f.image ? "" : "📁"}</div>
        <div class="cardname">${esc(f.name)}</div><div class="cardmeta">${n} élément${n > 1 ? "s" : ""}</div>
        <button class="more" data-more="${f.id}" aria-label="Options">⋯</button></div>`;
    })
    .join("");
  $("fileList").innerHTML = files
    .map((f) => {
      const preview = (f.text || "").split("\n").find((l) => l.trim()) || "";
      return `<div class="filerow" data-open-file="${f.id}">
        <div class="fileicon">${f.youtube?.videoId ? "🎵" : "📄"}</div>
        <div class="filemain"><div class="filename">${esc(f.name || "Sans titre")}</div>
        <div class="filemeta">${esc(preview.slice(0, 40))} · ${fmtDate(f.updatedAt)}</div></div>
        <button class="more" data-more="${f.id}" aria-label="Options">⋯</button></div>`;
    })
    .join("");
  $("emptyHint").hidden = kids.length > 0;
  store.set("folderId", state.folderId);
}

$("crumbs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-folder]");
  if (!b) return;
  state.folderId = b.dataset.folder || null;
  renderHome();
});
$("folderGrid").addEventListener("click", (e) => {
  const more = e.target.closest("[data-more]");
  if (more) return itemMenu(more.dataset.more);
  const c = e.target.closest("[data-open-folder]");
  if (c) { state.folderId = c.dataset.openFolder; renderHome(); }
});
$("fileList").addEventListener("click", (e) => {
  const more = e.target.closest("[data-more]");
  if (more) return itemMenu(more.dataset.more);
  const r = e.target.closest("[data-open-file]");
  if (r) openFile(r.dataset.openFile);
});

$("btnNewFile").onclick = async () => {
  const name = await ask("Nom du nouveau fichier", "");
  if (name === null) return;
  const now = Date.now();
  const doc = { id: db.newId(), type: "file", name: name || "Sans titre", parentId: state.folderId, createdAt: now, updatedAt: now, text: "", overrides: {}, comments: "", youtube: null };
  await db.put(doc);
  await refreshItems();
  openFile(doc.id, "orig");
};
$("btnNewFolder").onclick = async () => {
  const name = await ask("Nom du dossier", "");
  if (!name) return;
  const now = Date.now();
  await db.put({ id: db.newId(), type: "folder", name, parentId: state.folderId, createdAt: now, updatedAt: now, image: null });
  await refreshItems();
  renderHome();
};

function descendants(id) {
  const out = [];
  const walk = (pid) => children(pid).forEach((c) => { out.push(c.id); walk(c.id); });
  walk(id);
  return out;
}

function folderChoices(excludeId) {
  const excluded = new Set(excludeId ? [excludeId, ...descendants(excludeId)] : []);
  const out = [{ label: "🏠 Accueil", value: "__root__", indent: 0 }];
  const walk = (pid, depth) =>
    children(pid)
      .filter((x) => x.type === "folder" && !excluded.has(x.id))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"))
      .forEach((f) => { out.push({ label: "📁 " + f.name, value: f.id, indent: depth }); walk(f.id, depth + 1); });
  walk(null, 1);
  return out;
}

async function itemMenu(id) {
  const it = byId(id);
  if (!it) return;
  const isFolder = it.type === "folder";
  const actions = [
    ...(isFolder ? [] : [{ label: "📂 Ouvrir", value: "open" }]),
    { label: "✏️ Renommer", value: "rename" },
    { label: "↪ Déplacer vers…", value: "move" },
    ...(isFolder ? [{ label: "🖼 Choisir une image", value: "image" }] : [{ label: "⧉ Dupliquer", value: "dup" }]),
    ...(isFolder && it.image ? [{ label: "🚫 Retirer l'image", value: "noimage" }] : []),
    { label: "🗑 Supprimer", value: "delete", danger: true },
  ];
  const a = await menu(it.name || "Sans titre", actions);
  if (!a) return;
  if (a === "open") return openFile(id);
  if (a === "rename") {
    const n = await ask("Nouveau nom", it.name);
    if (!n) return;
    it.name = n; it.updatedAt = Date.now();
    await db.put(it);
  } else if (a === "move") {
    const dest = await menu("Déplacer « " + it.name + " » vers", folderChoices(isFolder ? id : null));
    if (!dest) return;
    it.parentId = dest === "__root__" ? null : dest;
    await db.put(it);
  } else if (a === "image") {
    const img = await pickImage();
    if (!img) return;
    it.image = img;
    await db.put(it);
  } else if (a === "noimage") {
    it.image = null;
    await db.put(it);
  } else if (a === "dup") {
    const now = Date.now();
    await db.put({ ...structuredClone(it), id: db.newId(), name: it.name + " (copie)", createdAt: now, updatedAt: now });
  } else if (a === "delete") {
    const ids = isFolder ? [id, ...descendants(id)] : [id];
    const msg = isFolder ? `Supprimer le dossier « ${it.name} » et ses ${ids.length - 1} élément(s) ?` : `Supprimer « ${it.name} » ?`;
    const ok = await menu(msg, [{ label: "🗑 Oui, supprimer définitivement", value: "yes", danger: true }]);
    if (ok !== "yes") return;
    await db.remove(ids);
    toast("Supprimé");
  }
  await refreshItems();
  renderHome();
}

/** Choisit une image dans la galerie et la réduit (carré 320 px, JPEG). */
function pickImage() {
  return new Promise((resolve) => {
    const input = $("imageInput");
    input.value = "";
    input.onchange = () => {
      const f = input.files[0];
      if (!f) return resolve(null);
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        const S = 320, c = document.createElement("canvas");
        c.width = c.height = S;
        const k = Math.max(S / img.width, S / img.height);
        const w = img.width * k, h = img.height * k;
        c.getContext("2d").drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); toast("Image illisible"); resolve(null); };
      img.src = url;
    };
    input.click();
  });
}

// ============================ Fichier ouvert ============================
let saveTimer = null;
function scheduleSave() {
  if (!state.doc) return;
  $("saved").textContent = "…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 600);
}
async function saveNow() {
  clearTimeout(saveTimer);
  if (!state.doc) return;
  state.doc.updatedAt = Date.now();
  await db.put(state.doc);
  $("saved").textContent = "✓ Enregistré";
}

function showView(v) {
  document.body.classList.toggle("view-home", v === "home");
  document.body.classList.toggle("view-file", v === "file");
  scrollTo(0, 0);
}

async function openFile(id, tab) {
  const doc = await db.get(id);
  if (!doc) return;
  state.doc = doc;
  doc.overrides ||= {};
  $("docTitle").value = doc.name || "";
  $("input").value = doc.text || "";
  $("notes").value = doc.comments || "";
  $("saved").textContent = "";
  reannotate();
  selectTab(tab || (doc.text ? state.tab : "orig"));
  showView("file");
  store.set("lastFile", id);
  setupYoutube();
}

async function closeFile() {
  exitSing();
  stopSpeaking();
  if (ytHandle) { ytHandle.destroy(); ytHandle = null; }
  await saveNow();
  state.doc = null;
  store.set("lastFile", null);
  await refreshItems();
  renderHome();
  showView("home");
}
$("btnHome").onclick = closeFile;

$("docTitle").addEventListener("input", () => { if (state.doc) { state.doc.name = $("docTitle").value.trim() || "Sans titre"; scheduleSave(); } });
$("notes").addEventListener("input", () => { if (state.doc) { state.doc.comments = $("notes").value; scheduleSave(); } });

function selectTab(t) {
  for (const b of $$(".tabs button")) b.classList.toggle("on", b.dataset.tab === t);
  for (const name of ["orig", "ruby", "notes"]) $("tab-" + name).hidden = name !== t;
  if (t !== "ruby") exitSing();
  store.set("tab", (state.tab = t));
}
$$(".tabs button").forEach((b) => (b.onclick = () => selectTab(b.dataset.tab)));

// ============================ Annotation / rendu ============================
function currentLines() {
  const ov = {};
  for (const [k, v] of Object.entries(state.doc?.overrides || {})) {
    const [li, ti] = k.split(":").map(Number);
    const t = state.lines[li]?.[ti];
    if (t && t.ch === v.ch && t.candidates.includes(v.r)) ov[k] = v.r;
  }
  return applyOverrides(state.lines, ov);
}

function render() {
  const { lines, words } = translateLines(currentLines());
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
            const cls = ["t" + t.reading.slice(-1)];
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
  $("output").innerHTML = out || `<p class="hint">Colle des paroles dans l'onglet « Original ».</p>`;
}

function reannotate() {
  state.lines = annotate(state.doc?.text || "");
  render();
}

let typeTimer;
$("input").addEventListener("input", () => {
  if (!state.doc) return;
  state.doc.text = $("input").value;
  scheduleSave();
  clearTimeout(typeTimer);
  typeTimer = setTimeout(reannotate, 200);
});
$("btnPaste").onclick = async () => {
  const t = await pasteText();
  if (t == null) { toast("Appui long dans la zone de texte → Coller"); $("input").focus(); return; }
  $("input").value = t;
  $("input").dispatchEvent(new Event("input"));
  toast("Collé · ouvre l'onglet « Rubis + traduction »");
};
$("btnClear").onclick = async () => {
  const ok = await menu("Effacer tout le texte original ?", [{ label: "✕ Oui, effacer", value: "yes", danger: true }]);
  if (ok !== "yes") return;
  $("input").value = "";
  if (state.doc) state.doc.overrides = {};
  $("input").dispatchEvent(new Event("input"));
  $("input").focus();
};

function exitSing() { document.body.classList.remove("sing"); $("btnSing").textContent = "⛶ Plein écran"; }
$("btnSing").onclick = () => {
  const on = !document.body.classList.contains("sing");
  if (!on) return exitSing();
  document.body.classList.add("sing");
  $("btnSing").textContent = "✕ Quitter";
};

// ============================ Réglages ============================
function applySettings() {
  const r = document.documentElement.style;
  r.setProperty("--base", state.base + "px");
  r.setProperty("--ruby", state.ruby / 100);
  r.setProperty("--lh", state.line / 100);
  const cl = document.body.classList;
  cl.toggle("dark", state.dark);
  cl.toggle("marks", state.marks);
  cl.toggle("tones", state.tones);
  cl.toggle("translate", state.translate);
  cl.toggle("colors", state.colors);
  $$(".modeYale").forEach((b) => b.classList.toggle("on", state.mode === "yale"));
  $$(".modeJp").forEach((b) => b.classList.toggle("on", state.mode === "jyutping"));
  $("vBase").textContent = state.base + " px";
  $("vRuby").textContent = state.ruby + " %";
  $("vLine").textContent = (state.line / 100).toFixed(1);
  $("vRate").textContent = state.rate + " %";
  for (const k of ["base", "ruby", "line", "dark", "marks", "tones", "mode", "translate", "colors", "rate"]) store.set(k, state[k]);
}
$$(".modeYale").forEach((b) => (b.onclick = () => { state.mode = "yale"; applySettings(); render(); }));
$$(".modeJp").forEach((b) => (b.onclick = () => { state.mode = "jyutping"; applySettings(); render(); }));
$$(".btnSettings").forEach((b) => (b.onclick = () => $("settings").showModal()));
const bindRange = (id, key) => {
  $(id).value = state[key];
  $(id).addEventListener("input", (e) => { state[key] = Number(e.target.value); applySettings(); });
};
const bindCheck = (id, key) => {
  $(id).checked = state[key];
  $(id).addEventListener("change", (e) => { state[key] = e.target.checked; applySettings(); });
};
bindRange("sBase", "base");
bindRange("sRuby", "ruby");
bindRange("sLine", "line");
bindRange("sRate", "rate");
bindCheck("sDark", "dark");
bindCheck("sMarks", "marks");
bindCheck("sToneColor", "tones");
bindCheck("sTranslate", "translate");
bindCheck("sColors", "colors");

// Copie de sécurité / restauration
$("btnBackup").onclick = async () => {
  const data = JSON.stringify({ app: "CantonaisRuby", version: 1, exportedAt: new Date().toISOString(), items: await db.all() });
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  saveFile(new TextEncoder().encode(data), `cantonaisruby-sauvegarde-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`, "application/json");
};
$("btnRestore").onclick = () => { $("restoreInput").value = ""; $("restoreInput").click(); };
$("restoreInput").onchange = async () => {
  const f = $("restoreInput").files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data.items)) throw new Error();
    await db.putMany(data.items.filter((x) => x && x.id && (x.type === "file" || x.type === "folder")));
    await refreshItems();
    renderHome();
    toast(`${data.items.length} élément(s) restauré(s)`);
  } catch {
    toast("Fichier de sauvegarde invalide");
  }
};
if (window.AndroidBridge?.checkUpdate) {
  $("btnUpdate").hidden = false;
  $("btnUpdate").onclick = () => window.AndroidBridge.checkUpdate();
  $("appVersion").textContent = "Version " + window.AndroidBridge.version();
}

// ============================ Polyphones ============================
let pickKey = null, pickChar = "";
$("output").addEventListener("click", (e) => {
  const spk = e.target.closest("button.spk");
  if (spk) return speakLine(Number(spk.dataset.li));
  const rb = e.target.closest("ruby.poly");
  if (!rb) return;
  pickKey = rb.dataset.k;
  const [li, ti] = pickKey.split(":").map(Number);
  const tok = currentLines()[li][ti];
  pickChar = tok.ch;
  $("pickTitle").textContent = `${tok.ch} — choisir la lecture`;
  $("pickList").innerHTML = tok.candidates
    .map((c, i) => `<button value="pick" data-r="${c}" class="${c === tok.reading ? "cur" : ""}">${esc(formatReading(c, "yale"))}<small>${c}${i === 0 ? " · auto" : ""}</small></button>`)
    .join("");
  $("picker").showModal();
});
$("pickSpeak").addEventListener("click", () => speak(pickChar, state.rate / 100));
$("pickList").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-r]");
  if (!b || !state.doc) return;
  const [li, ti] = pickKey.split(":").map(Number);
  state.doc.overrides[pickKey] = { ch: state.lines[li][ti].ch, r: b.dataset.r };
  scheduleSave();
  render();
});
$("pickReset").addEventListener("click", () => {
  if (!state.doc) return;
  delete state.doc.overrides[pickKey];
  scheduleSave();
  render();
});

// ============================ Voix ============================
let speakingLi = null;
function speakLine(li) {
  if (speakingLi === li) { stopSpeaking(); speakingLi = null; return; }
  speakingLi = li;
  speak(state.lines[li].map((t) => t.ch).join(""), state.rate / 100, () => { speakingLi = null; });
}

// ============================ YouTube ============================
let ytHandle = null;
function ytLabel() {
  const y = state.doc?.youtube;
  if (!y?.videoId) return "▶ Aucune vidéo YouTube";
  const t = y.time || 0;
  const mmss = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  return `▶ ${y.title || "Vidéo " + y.videoId} · ${mmss}`;
}
function setupYoutube() {
  if (ytHandle) { ytHandle.destroy(); ytHandle = null; }
  const y = state.doc?.youtube;
  $("ytTitle").textContent = ytLabel();
  $("ytToggle").hidden = !y?.videoId;
  const collapsed = store.get("ytCollapsed", false);
  $("ytFrame").hidden = !y?.videoId || collapsed;
  $("ytToggle").textContent = collapsed ? "▼" : "▲";
  if (y?.videoId && !collapsed) startPlayer();
}
function startPlayer() {
  const y = state.doc.youtube;
  const docId = state.doc.id;
  mountPlayer("ytHost", y.videoId, y.time || 0, (time, title) => {
    if (!state.doc || state.doc.id !== docId) return;
    const yy = state.doc.youtube;
    if (!yy) return;
    const changed = yy.time !== time || (title && yy.title !== title);
    yy.time = time;
    if (title) yy.title = title;
    $("ytTitle").textContent = ytLabel();
    if (changed) scheduleSave();
  })
    .then((h) => { ytHandle = h; })
    .catch((e) => toast(e.message));
}
$("ytChange").onclick = async () => {
  if (!state.doc) return;
  const cur = state.doc.youtube?.videoId ? "https://youtu.be/" + state.doc.youtube.videoId : "";
  const url = await ask("Lien YouTube du morceau", cur);
  if (url === null) return;
  if (!url) { state.doc.youtube = null; scheduleSave(); return setupYoutube(); }
  const id = parseVideoId(url);
  if (!id) return toast("Lien YouTube non reconnu");
  if (id !== state.doc.youtube?.videoId) state.doc.youtube = { videoId: id, title: "", time: 0 };
  store.set("ytCollapsed", false);
  scheduleSave();
  setupYoutube();
};
$("ytToggle").onclick = () => {
  store.set("ytCollapsed", !store.get("ytCollapsed", false));
  setupYoutube();
};

// ============================ Démarrage ============================
async function migrateLegacy() {
  // v1.0.x : un seul texte dans localStorage -> premier fichier
  if (store.get("migrated", false)) return;
  const all = await db.all();
  const text = store.get("text", "");
  if (!all.length) {
    const now = Date.now();
    await db.put({
      id: db.newId(), type: "file", name: text ? "Mon texte" : "Exemple : 月光光", parentId: null, createdAt: now, updatedAt: now,
      text: text || "月光光，照地堂\n我哋一齊唱歌啦", overrides: store.get("overrides", {}), comments: "", youtube: null,
    });
  }
  store.set("migrated", true);
}

(async () => {
  applySettings();
  try {
    await migrateLegacy();
    await refreshItems();
  } catch (e) {
    toast("Stockage indisponible : " + e.message);
  }
  renderHome();
  const last = store.get("lastFile", null);
  if (last && byId(last)) await openFile(last);
  else showView("home");
  fetch("fr-dict.tsv")
    .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
    .then((t) => { setDictionary(t); render(); })
    .catch(() => toast("Dictionnaire français indisponible"));
})();

// Enregistrer avant de quitter / mettre en arrière-plan
document.addEventListener("visibilitychange", () => { if (document.hidden) saveNow(); });
// Bouton retour Android : plein écran -> fichier -> accueil
window.__onBack = () => {
  for (const d of $$("dialog[open]")) { d.close(); return 1; }
  if (document.body.classList.contains("sing")) { exitSing(); return 1; }
  if (state.doc) { closeFile(); return 1; }
  if (state.folderId) { state.folderId = byId(state.folderId)?.parentId ?? null; renderHome(); return 1; }
  return 0;
};
if ("serviceWorker" in navigator && location.protocol === "https:" && !window.AndroidBridge) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
