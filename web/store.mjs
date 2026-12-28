// Local event log (IndexedDB) and synchronisation with the server.
import { readLegacyStore } from './legacy.mjs';

const BATCH = 500, TIMEOUT = 15000;
const records = new Map(); // id => { id, event, synced }
let db, running = null, timer = null, onChange = () => {};
export const status = { online: null };

const request = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const committed = (tx) => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error); });

export async function openStore() {
  const open = indexedDB.open('toeic-practice', 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('events', { keyPath: 'id' });
    open.result.createObjectStore('meta');
  };
  db = await request(open);
  for (const r of await request(db.transaction('events').objectStore('events').getAll())) records.set(r.id, r);
  if (!(await getMeta('imported'))) {
    const old = await readLegacyStore();
    await write(old.filter((e) => !records.has(e.id)).map((event) => ({ id: event.id, event, synced: 0 })));
    await setMeta({ imported: true });
  }
  navigator.storage?.persist?.();
}

export const allEvents = () => [...records.values()].map((r) => r.event);
export const pendingCount = () => [...records.values()].filter((r) => !r.synced).length;
export const onSync = (listener) => { onChange = listener; };

async function write(list) {
  const tx = db.transaction('events', 'readwrite');
  for (const r of list) { records.set(r.id, r); tx.objectStore('events').put(r); }
  await committed(tx);
}
export async function record(...events) {
  await write(events.map((event) => ({ id: event.id, event, synced: 0 })));
  scheduleSync();
}

const getMeta = (key) => request(db.transaction('meta').objectStore('meta').get(key));
async function setMeta(values) {
  const tx = db.transaction('meta', 'readwrite');
  for (const [k, v] of Object.entries(values)) tx.objectStore('meta').put(v, k);
  await committed(tx);
}

export const scheduleSync = (delay = 1500) => { clearTimeout(timer); timer = setTimeout(sync, delay); };
export function sync() {
  return (running ??= run()
    .catch(() => { status.online = false; onChange(false); })
    .finally(() => { running = null; }));
}

async function call(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function pull() {
  let changed = false;
  for (;;) {
    const after = (await getMeta('cursor')) || 0, res = await call('/api/events?after=' + after), known = await getMeta('server');
    if (known !== res.server) {
      // A new or rebuilt server: send it everything again.
      if (known) await write([...records.values()].map((r) => ({ ...r, synced: 0 })));
      await setMeta({ server: res.server, cursor: 0 });
      if (after) continue;
    }
    const fresh = res.events.filter((e) => {
      const mine = records.get(e.id)?.event;
      return !mine || (e.type === 'draft' ? e.t > mine.t : JSON.stringify(mine) !== JSON.stringify(e));
    });
    if (fresh.length) { await write(fresh.map((event) => ({ id: event.id, event, synced: 1 }))); changed = true; }
    await setMeta({ cursor: res.cursor });
    if (!res.more) return changed;
  }
}

async function run() {
  let changed = await pull();
  for (;;) {
    const batch = [...records.values()].filter((r) => !r.synced).slice(0, BATCH);
    if (!batch.length) break;
    const res = await call('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch.map((r) => r.event)) });
    if (res.server !== (await getMeta('server'))) return scheduleSync();
    // Records changed while sending stay unsynced and go out in the next round.
    await write(batch.filter((r) => records.get(r.id) === r).map((r) => ({ ...r, synced: 1 })));
  }
  changed = (await pull()) || changed;
  status.online = true;
  onChange(changed);
}
