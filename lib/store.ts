// Local event log and recordings (IndexedDB), one database per account, and synchronisation with the server. Browser only.
import type { AppendResult, EventPage, LogEvent } from './types.ts';

interface Entry { id: string; event: LogEvent; synced: 0 | 1 }
interface Recording { id: string; type: string; data: ArrayBuffer }
/** `pending`: events and recordings the server does not have yet. `signedOut`: the server wants a new login; nothing local is lost. */
export interface Snapshot { events: LogEvent[]; pending: number; online: boolean | null; signedOut: boolean }

const BATCH = 500, TIMEOUT = 15000, UPLOAD_TIMEOUT = 120000, OLD_DATABASE = 'toeic-practice';
const EMPTY: Snapshot = { events: [], pending: 0, online: null, signedOut: false };
const entries = new Map<string, Entry>(), listeners = new Set<() => void>();
let db: IDBDatabase, snapshot = EMPTY, online: boolean | null = null, signedOut = false, unsentRecordings = 0;
let running: Promise<void> | null = null, timer: ReturnType<typeof setTimeout> | undefined;

const request = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const committed = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(tx.error); });

function publish() {
  const list = [...entries.values()];
  snapshot = { events: list.map((r) => r.event), pending: list.filter((r) => !r.synced).length + unsentRecordings, online, signedOut };
  listeners.forEach((notify) => notify());
}
export const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const getSnapshot = () => snapshot;
export const getServerSnapshot = () => EMPTY;
export const allEvents = () => [...entries.values()].map((r) => r.event);

const databaseOf = (user: string) => `toeic-${user}`;
let opening: Promise<void> | undefined;
/** `importOld`: also take over what the version without accounts had not sent yet. */
export const openStore = (user: string, importOld: boolean) => (opening ??= load(user, importOld));

async function load(user: string, importOld: boolean) {
  const open = indexedDB.open(databaseOf(user), 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('events', { keyPath: 'id' });
    open.result.createObjectStore('meta');
    open.result.createObjectStore('recordings', { keyPath: 'id' });
  };
  db = await request(open);
  for (const r of await request<Entry[]>(db.transaction('events').objectStore('events').getAll())) entries.set(r.id, r);
  unsentRecordings = await request(db.transaction('recordings').objectStore('recordings').count());
  if (importOld && !(await getMeta<boolean>('imported'))) {
    await write((await unsentOldEvents()).filter((e) => !entries.has(e.id)).map((event) => ({ id: event.id, event, synced: 0 })));
    await setMeta({ imported: true });
  }
  publish();
  void navigator.storage?.persist?.();
}
async function unsentOldEvents(): Promise<LogEvent[]> {
  if (!(await indexedDB.databases()).some((d) => d.name === OLD_DATABASE)) return [];
  const old = await request(indexedDB.open(OLD_DATABASE)), rows = await request<Entry[]>(old.transaction('events').objectStore('events').getAll());
  old.close();
  return rows.filter((r) => !r.synced).map((r) => r.event);
}
/** Removes this account's data from the device. Only call it when nothing is pending. */
export async function eraseStore(user: string) {
  clearTimeout(timer);
  db.close();
  for (const name of [databaseOf(user), OLD_DATABASE]) await request(indexedDB.deleteDatabase(name));
  for (const key of await caches.keys()) if (key.startsWith('tests-')) await caches.delete(key);
}

export async function saveRecording(id: string, sound: Blob) {
  const recording: Recording = { id, type: sound.type.split(';')[0], data: await sound.arrayBuffer() }, tx = db.transaction('recordings', 'readwrite');
  tx.objectStore('recordings').put(recording);
  await committed(tx);
  unsentRecordings++;
  publish();
  scheduleSync();
}
/** Where to play a recording from: this device while it is unsent, then the server. */
export async function recordingUrl(id: string) {
  const local = await request<Recording | undefined>(db.transaction('recordings').objectStore('recordings').get(id));
  return local ? URL.createObjectURL(new Blob([local.data], { type: local.type })) : `/api/recordings/${id}`;
}
/** One failed upload does not hold back the others. */
async function sendRecordings() {
  let failure: unknown;
  for (const id of await request(db.transaction('recordings').objectStore('recordings').getAllKeys())) {
    const { type, data } = await request<Recording>(db.transaction('recordings').objectStore('recordings').get(id));
    try {
      await call(`/api/recordings/${id}`, { method: 'PUT', headers: { 'content-type': type }, body: data }, UPLOAD_TIMEOUT);
      const tx = db.transaction('recordings', 'readwrite');
      tx.objectStore('recordings').delete(id);
      await committed(tx);
      unsentRecordings--;
    } catch (error) { failure = error; }
  }
  if (failure) throw failure;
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

async function call<T>(url: string, options?: RequestInit, timeout = TIMEOUT): Promise<T> {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
  signedOut = res.status === 401;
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
  await sendRecordings();
}
