// Serves the app and stores the event log. Listens on 127.0.0.1 only; put an HTTPS proxy
// such as `tailscale serve` in front of it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
};
const MAX_BODY = 8 << 20, PAGE_SIZE = 2000, BACKUPS_KEPT = 14;

const isValid = (e) =>
  e && typeof e.id === 'string' && e.id.length > 0 && e.id.length <= 120 && Number.isFinite(e.t) && typeof e.attempt === 'string' &&
  (e.type === 'submit' || e.type === 'draft' ||
    (e.type === 'answer' && typeof e.question === 'string' && typeof e.correct === 'boolean' && Number.isFinite(e.seconds)));

const hash = (...parts) => parts.reduce((h, p) => h.update(p), crypto.createHash('sha256')).digest('hex');

/** Load every file into memory, so no request path can reach outside the two folders. */
function loadFiles(webDir, testsDir) {
  const files = new Map();
  const read = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue;
      const file = path.join(entry.parentPath, entry.name);
      files.set(prefix + path.relative(dir, file).split(path.sep).join('/'), fs.readFileSync(file));
    }
  };
  read(webDir, '/');
  read(testsDir, '/tests/');

  const isTest = (url) => url.startsWith('/tests/');
  const hashOf = (filter) => hash(...[...files.keys()].filter(filter).sort().flatMap((url) => [url, files.get(url)])).slice(0, 12);
  if (files.has('/sw.js')) {
    const shell = [...files.keys()].filter((url) => !isTest(url) && url !== '/sw.js' && url !== '/index.html');
    const source = files.get('/sw.js').toString()
      .replace('__SHELL__', JSON.stringify(['/', ...shell]))
      .replace('__SHELL_HASH__', hashOf((url) => !isTest(url)))
      .replace('__TESTS_HASH__', hashOf(isTest));
    files.set('/sw.js', Buffer.from(source));
  }

  const served = new Map();
  for (const [url, body] of files) {
    const ext = path.extname(url);
    served.set(url, { type: TYPES[ext] || 'application/octet-stream', body, gzip: ext === '.png' ? null : zlib.gzipSync(body), etag: `"${hash(body).slice(0, 20)}"` });
  }
  if (served.has('/index.html')) served.set('/', served.get('/index.html'));
  return served;
}

function openLog(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, t REAL NOT NULL, type TEXT NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  db.prepare('INSERT OR IGNORE INTO meta VALUES(?, ?)').run('server', crypto.randomUUID());
  const server = db.prepare("SELECT value FROM meta WHERE key='server'").get().value;
  const find = db.prepare('SELECT t, type FROM events WHERE id=?'), remove = db.prepare('DELETE FROM events WHERE id=?');
  const insert = db.prepare('INSERT INTO events(id, t, type, body) VALUES(?, ?, ?, ?)');
  const page = db.prepare('SELECT seq, body FROM events WHERE seq>? ORDER BY seq LIMIT ?');

  return {
    db,
    read(after) {
      const rows = page.all(after, PAGE_SIZE);
      return { server, events: rows.map((r) => JSON.parse(r.body)), cursor: rows.at(-1)?.seq ?? after, more: rows.length === PAGE_SIZE };
    },
    append(list) {
      let saved = 0;
      const rejected = [];
      db.exec('BEGIN');
      try {
        for (const e of list) {
          if (!isValid(e)) { rejected.push(e?.id ?? null); continue; }
          const existing = find.get(e.id);
          // Events are immutable, except drafts, where the newest version wins.
          if (existing && !(existing.type === 'draft' && e.type === 'draft' && e.t > existing.t)) continue;
          if (existing) remove.run(e.id);
          insert.run(e.id, e.t, e.type, JSON.stringify(e));
          saved++;
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return { server, saved, rejected };
    },
  };
}

function backUp(db, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `log-${new Date().toISOString().slice(0, 10)}.sqlite`);
  if (!fs.existsSync(file)) db.prepare('VACUUM INTO ?').run(file);
  const old = fs.readdirSync(dir).filter((f) => /^log-\d{4}-\d\d-\d\d\.sqlite$/.test(f)).sort().slice(0, -BACKUPS_KEPT);
  for (const f of old) fs.unlinkSync(path.join(dir, f));
}

export function createServer({ dbFile, webDir, testsDir, backupDir }) {
  const log = openLog(dbFile), files = loadFiles(webDir, testsDir);
  let timer;
  if (backupDir) {
    backUp(log.db, backupDir);
    timer = setInterval(() => { try { backUp(log.db, backupDir); } catch (error) { console.error('Backup failed:', error.message); } }, 3600e3);
    timer.unref();
  }

  const server = http.createServer((req, res) => {
    const json = (code, value) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)); };
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { return json(400, { error: 'bad url' }); }

    if (url.pathname === '/api/events' && req.method === 'GET') return json(200, log.read(Number(url.searchParams.get('after')) || 0));
    if (url.pathname === '/api/events' && req.method === 'POST') {
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(415, { error: 'expected JSON' });
      const chunks = [];
      let size = 0;
      req.on('data', (c) => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
      req.on('end', () => {
        if (size > MAX_BODY) return json(413, { error: 'too large' });
        let list;
        try { list = JSON.parse(Buffer.concat(chunks)); } catch { return json(400, { error: 'invalid JSON' }); }
        if (!Array.isArray(list)) return json(400, { error: 'expected an array' });
        try { json(200, log.append(list)); } catch (error) { console.error(error); json(500, { error: 'write failed' }); }
      });
      return;
    }

    const file = req.method === 'GET' || req.method === 'HEAD' ? files.get(url.pathname) : null;
    if (!file) return json(404, { error: 'not found' });
    const headers = { 'content-type': file.type, 'cache-control': 'no-cache', etag: file.etag, 'x-content-type-options': 'nosniff', vary: 'accept-encoding' };
    if (req.headers['if-none-match'] === file.etag) { res.writeHead(304, headers); return res.end(); }
    const gzip = file.gzip && /gzip/.test(req.headers['accept-encoding'] || '');
    res.writeHead(200, gzip ? { ...headers, 'content-encoding': 'gzip' } : headers);
    res.end(req.method === 'HEAD' ? undefined : gzip ? file.gzip : file.body);
  });
  server.on('close', () => { clearInterval(timer); log.db.close(); });
  return server;
}

/** The private question bank if present, otherwise the bundled sample. */
export const findTestsDir = (root) => [path.join(root, 'tests-data'), path.join(root, 'sample')].find((d) => fs.existsSync(path.join(d, 'index.json')));

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const root = import.meta.dirname, data = process.env.DATA_DIR || path.join(root, 'data'), port = Number(process.env.PORT) || 8787;
  fs.mkdirSync(data, { recursive: true });
  const server = createServer({ dbFile: path.join(data, 'log.sqlite'), webDir: path.join(root, 'web'), testsDir: findTestsDir(root), backupDir: path.join(data, 'backups') });
  server.listen(port, '127.0.0.1', () => console.log(`Listening on http://127.0.0.1:${port}`));
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
}
