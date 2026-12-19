// Pont vers l'application Android (objet window.AndroidBridge injecté par
// MainActivity) avec repli navigateur pour la PWA.
const bridge = typeof window !== "undefined" ? window.AndroidBridge : undefined;
export const isAndroid = !!bridge;

function bytesToBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function copyRich(html, text) {
  if (bridge) { bridge.copyHtml(html, text); return true; }
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ]);
    return true;
  } catch {
    // Repli : sélection + execCommand (conserve le HTML dans la plupart des navigateurs)
    const div = document.createElement("div");
    div.contentEditable = "true";
    div.style.cssText = "position:fixed;left:-9999px;top:0";
    div.innerHTML = html;
    document.body.appendChild(div);
    const range = document.createRange();
    range.selectNodeContents(div);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const ok = document.execCommand("copy");
    sel.removeAllRanges();
    div.remove();
    return ok;
  }
}

export async function pasteText() {
  if (bridge) return bridge.getClipboardText() || "";
  try { return await navigator.clipboard.readText(); } catch { return null; }
}

/** Enregistre un fichier (Android : sélecteur « Enregistrer sous »). */
export function saveFile(bytes, filename, mime) {
  if (bridge) { bridge.saveFile(bytesToBase64(bytes), filename, mime); return; }
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Partage un fichier vers une autre app (Word, Drive, Gmail…). */
export async function shareFile(bytes, filename, mime) {
  if (bridge) { bridge.shareFile(bytesToBase64(bytes), filename, mime); return; }
  const file = new File([bytes], filename, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: filename });
  } else {
    saveFile(bytes, filename, mime);
  }
}

export function toast(msg) {
  if (bridge && bridge.toast) { bridge.toast(msg); return; }
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2200);
}

// --- Synthèse vocale (cantonais de Hong Kong) -------------------------------------
let speakDone = null;
if (typeof window !== "undefined") window.__speakDone = () => { const f = speakDone; speakDone = null; f && f(); };

export function speak(text, rate = 0.9, onDone) {
  speakDone = onDone || null;
  if (bridge && bridge.speak) { bridge.speak(text, rate); return; }
  if (!("speechSynthesis" in window)) { toast("Synthèse vocale indisponible"); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-HK";
  u.rate = rate;
  const voice = speechSynthesis.getVoices().find((v) => /zh[-_]HK|yue/i.test(v.lang));
  if (voice) u.voice = voice;
  else toast("Aucune voix cantonaise installée : la lecture peut être en mandarin");
  u.onend = u.onerror = () => window.__speakDone();
  speechSynthesis.speak(u);
}

export function stopSpeaking() {
  speakDone = null;
  if (bridge && bridge.stopSpeaking) { bridge.stopSpeaking(); return; }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}
