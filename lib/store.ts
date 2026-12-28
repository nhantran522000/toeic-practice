// Local event log (IndexedDB) and synchronisation with the server. Browser only.
import { readLegacyStore } from './legacy.ts';
import type { AppendResult, EventPage, LogEvent } from './types.ts';

interface Entry { id: string; event: LogEvent; synced: 0 | 1 }
export interface Snapshot { events: LogEvent[]; pending: number; online: boolean | null }

const BATCH = 500, TIMEOUT = 15000;
const EMPTY: Snapshot = { events: [], pending: 0, online: null };
const entries = new Map<string, Entry>(), listeners = new Set<() => void>();
let db: IDBDatabase, snapshot = EMPTY, online: boolean | null = null;
let running: Promise<void> | null = null, timer: ReturnType<typeof setTimeout> | undefined;

const request = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const committed = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(tx.error); });

function publish() {
  const list = [...entries.values()];
  snapshot = { events: list.map((r) => r.event), pending: list.filter((r) => !r.synced).length, online };
  listeners.forEach((notify) => notify());
}
export const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const getSnapshot = () => snapshot;
export const getServerSnapshot = () => EMPTY;
export const allEvents = () => [...entries.values()].map((r) => r.event);

let opening: Promise<void> | undefined;
export const openStore = () => (opening ??= load());

async function load() {
  const open = indexedDB.open('toeic-practice', 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('events', { keyPath: 'id' });
    open.result.createObjectStore('meta');
  };
  db = await request(open);
  for (const r of await request<Entry[]>(db.transaction('events').objectStore('events').getAll())) entries.set(r.id, r);
  if (!(await getMeta<boolean>('imported'))) {
    const old = await readLegacyStore();
    await write(old.filter((e) => !entries.has(e.id)).map((event) => ({ id: event.id, event, synced: 0 })));
    await setMeta({ imported: true });
  }
  publish();
  void navigator.storage?.persist?.();
}

async function write(list: Entry[]) {
  const tx = db.transaction('events', 'readwrite');
  for (const r of list) { entries.set(r.id, r); tx.objectStore('events').put(r); }
  await committed(tx);
}
export async function record(...events: LogEvent[]) {
  await write(events.map((event) => ({ id: event.id, event, synced: 0 })));
  publish();
  scheduleSync();
}

const getMeta = <T>(key: string) => request<T | undefined>(db.transaction('meta').objectStore('meta').get(key));
async function setMeta(values: Record<string, unknown>) {
  const tx = db.transaction('meta', 'readwrite');
  for (const [k, v] of Object.entries(values)) tx.objectStore('meta').put(v, k);
  await committed(tx);
}

export function scheduleSync(delay = 1500) {
  clearTimeout(timer);
  timer = setTimeout(sync, delay);
}
export function sync() {
  return (running ??= run()
    .then(() => { online = true; }, () => { online = false; })
    .finally(() => { running = null; publish(); }));
}

async function call<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function pull() {
  for (;;) {
    const after = (await getMeta<number>('cursor')) || 0, known = await getMeta<string>('server');
    const res = await call<EventPage>(`/api/events?after=${after}`);
    if (known !== res.server) {
      // A new or rebuilt server: send it everything again.
      if (known) await write([...entries.values()].map((r) => ({ ...r, synced: 0 })));
      await setMeta({ server: res.server, cursor: 0 });
      if (after) continue;
    }
    const fresh = res.events.filter((e) => {
      const mine = entries.get(e.id)?.event;
      return !mine || (e.type === 'draft' ? e.t > mine.t : JSON.stringify(mine) !== JSON.stringify(e));
    });
    if (fresh.length) await write(fresh.map((event) => ({ id: event.id, event, synced: 1 })));
    await setMeta({ cursor: res.cursor });
    if (!res.more) return;
  }
}

async function run() {
  await pull();
  for (;;) {
    const batch = [...entries.values()].filter((r) => !r.synced).slice(0, BATCH);
    if (!batch.length) break;
    const res = await call<AppendResult>('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch.map((r) => r.event)) });
    if (res.server !== (await getMeta<string>('server'))) return scheduleSync();
    // Entries changed while sending stay unsynced and go out in the next round.
    await write(batch.filter((r) => entries.get(r.id) === r).map((r) => ({ ...r, synced: 1 })));
  }
  await pull();
}
