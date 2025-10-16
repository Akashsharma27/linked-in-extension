// chatsDB.js
const DB_NAME = "LinkedInPOC_DB_v1";
const STORE_PROFILES = "profiles";
const STORE_CHATS = "chats";

export function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = (ev) => {
      const db = ev.target.result;
      if (!db.objectStoreNames.contains(STORE_PROFILES)) {
        db.createObjectStore(STORE_PROFILES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_CHATS)) {
        db.createObjectStore(STORE_CHATS, { keyPath: "id" });
      }
    };
    req.onsuccess = (ev) => resolve(ev.target.result);
    req.onerror = (ev) => reject(ev.target.error);
  });
}

export async function saveProfile(profile) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_PROFILES, "readwrite");
    const store = tx.objectStore(STORE_PROFILES);
    store.put(profile);
    tx.oncomplete = () => res(true);
    tx.onerror = (e) => rej(e.target.error);
  });
}

export async function saveChats(chats = []) {
  if (!Array.isArray(chats) || chats.length === 0) return 0;
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_CHATS, "readwrite");
    const store = tx.objectStore(STORE_CHATS);
    for (const c of chats) {
      try { store.put(c); } catch (e) { console.warn("put err", e); }
    }
    tx.oncomplete = () => res(chats.length);
    tx.onerror = (e) => rej(e.target.error);
  });
}

export async function getAllProfiles() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_PROFILES, "readonly");
    const store = tx.objectStore(STORE_PROFILES);
    const req = store.getAll();
    req.onsuccess = () => res(req.result);
    req.onerror = (e) => rej(e.target.error);
  });
}

export async function getAllChats() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_CHATS, "readonly");
    const store = tx.objectStore(STORE_CHATS);
    const req = store.getAll();
    req.onsuccess = () => res(req.result);
    req.onerror = (e) => rej(e.target.error);
  });
}

export async function clearAll() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction([STORE_PROFILES, STORE_CHATS], "readwrite");
    tx.objectStore(STORE_PROFILES).clear();
    tx.objectStore(STORE_CHATS).clear();
    tx.oncomplete = () => res(true);
    tx.onerror = (e) => rej(e.target.error);
  });
}
