// Persistence. Every saved thing is a "record" (a plain object) under a key:
//   meta            app settings (active character...)
//   char-<id>       a character sheet
//   sess-<id>       one session recap (has charId)
//   hb-<id>         one homebrew item
// Inside Claude, records live in the viewer's private artifact database so
// they follow them across devices. Elsewhere (GitHub Pages, a local server)
// they live in this browser's localStorage.

const LS_KEY = "adventurers-ledger.v1";
const WRITE_DELAY = 700;

let mode = "memory"; // "cloud" | "local" | "memory"
let col = null; // db collection for cloud mode
const records = new Map();
const pending = new Map(); // key -> {timer, value|null(delete)}
const inflight = new Map(); // key -> promise
let listeners = [];
let lastError = "";

const emit = () => listeners.forEach((f) => f(status()));
export const onStatus = (f) => listeners.push(f);

export function status() {
  const busy = pending.size > 0 || inflight.size > 0;
  return { mode, busy, error: lastError };
}

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: "timeout", message: "timed out" }), ms))]);

function lsRead() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return null;
  }
}

function lsWrite() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(records)));
    lastError = "";
    return true;
  } catch (e) {
    lastError = e && e.name === "QuotaExceededError" ? "This browser's storage is full. Export a backup." : "Couldn't save in this browser.";
    return false;
  }
}

/** Load everything. Resolves to the storage mode in use. */
export async function init() {
  const host = typeof window !== "undefined" && window.claude && typeof window.claude.use === "function";
  if (host) {
    try {
      const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
      const id = db && user ? await user.id() : null;
      if (db && id) {
        col = db.collection("data/users/" + id);
        const snap = await withTimeout(col.get(), 10000);
        for (const d of snap.docs) if (d.exists) records.set(d.id, structuredClone(d.data()));
        mode = "cloud";
        emit();
        return mode;
      }
    } catch (e) {
      lastError = "Couldn't reach your saved characters, so changes are kept in this browser for now.";
      col = null;
    }
  }
  const local = lsRead();
  if (local) {
    for (const [k, v] of Object.entries(local)) records.set(k, v);
    mode = "local";
  } else {
    mode = "memory";
    lastError = lastError || "This browser won't let the page save. Use Export to keep a copy.";
  }
  emit();
  return mode;
}

export const get = (key) => records.get(key);
export const keys = (prefix) => [...records.keys()].filter((k) => k.startsWith(prefix));
export const all = (prefix) => keys(prefix).map((k) => records.get(k));
export const snapshot = () => Object.fromEntries(records);

/** Save a record (coalesced: one write per pause, one write at a time per key). */
export function put(key, value) {
  records.set(key, value);
  schedule(key, value);
}

export function del(key) {
  records.delete(key);
  schedule(key, null);
}

function schedule(key, value) {
  const p = pending.get(key);
  if (p) clearTimeout(p.timer);
  const timer = setTimeout(() => flushKey(key), WRITE_DELAY);
  pending.set(key, { timer, value });
  emit();
}

async function flushKey(key) {
  if (inflight.has(key)) {
    // wait for the running write, then write the newest value
    await inflight.get(key).catch(() => {});
    if (!pending.has(key)) return;
  }
  const p = pending.get(key);
  if (!p) return;
  pending.delete(key);
  const job = write(key, p.value);
  inflight.set(key, job);
  emit();
  try {
    await job;
  } finally {
    inflight.delete(key);
    emit();
  }
}

async function write(key, value, attempt = 0) {
  if (mode === "local") return lsWrite();
  if (mode !== "cloud") return;
  try {
    const ref = col.doc(key);
    if (value == null) await ref.delete();
    else await ref.set(JSON.parse(JSON.stringify(value)));
    lastError = "";
  } catch (e) {
    const code = e && e.code;
    if ((code === "unavailable" || code === "timeout") && attempt < 2) {
      await new Promise((r) => setTimeout(r, 800 + Math.random() * 1200));
      return write(key, value, attempt + 1);
    }
    lastError =
      code === "quota_exceeded" ? "Your save space is full. Delete old items or export a backup." :
      code === "invalid_argument" ? "That record is too large to save. Shorten it or split it up." :
      "Saving failed. Your latest changes may not be stored. Export a backup to be safe.";
    throw e;
  }
}

/** Write everything now (used before export and on page hide). */
export async function flushAll() {
  const ks = [...pending.keys()];
  ks.forEach((k) => clearTimeout(pending.get(k).timer));
  await Promise.allSettled(ks.map(flushKey));
}

/** Replace or merge records from a backup. */
export function importRecords(obj, { replace = false } = {}) {
  if (replace) for (const k of [...records.keys()]) if (!(k in obj)) del(k);
  for (const [k, v] of Object.entries(obj)) {
    if (!/^(meta|char-|sess-|hb-|lib-)/.test(k) || typeof v !== "object" || !v) continue;
    put(k, v);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (mode === "local" && pending.size) lsWrite();
    flushAll();
  });
}
