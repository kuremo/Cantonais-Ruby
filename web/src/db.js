// Stockage local des fichiers et dossiers (IndexedDB, dans l'appli, hors ligne).
// Élément : { id, type: "file"|"folder", name, parentId, createdAt, updatedAt,
//   fichier : text, overrides, comments, youtube: { videoId, title, time }
//   dossier : image (data URL JPEG) }
const DB_NAME = "cantonaisruby";
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const st = req.result.createObjectStore("items", { keyPath: "id" });
      st.createIndex("parentId", "parentId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction("items", mode);
    const st = t.objectStore("items");
    let result;
    Promise.resolve(fn(st)).then((r) => (result = r));
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
  });
}

const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function all() {
  const db = await open();
  return reqP(db.transaction("items").objectStore("items").getAll());
}
export async function get(id) {
  const db = await open();
  return reqP(db.transaction("items").objectStore("items").get(id));
}
export function put(item) {
  return tx("readwrite", (st) => { st.put(item); });
}
export function remove(ids) {
  return tx("readwrite", (st) => { for (const id of ids) st.delete(id); });
}
export function putMany(items) {
  return tx("readwrite", (st) => { for (const it of items) st.put(it); });
}
