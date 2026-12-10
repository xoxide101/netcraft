// The local record: a small SQLite database (sql.js, WebAssembly) in this
// browser. It holds what each scan saw, so a question about the past has an
// answer: when a port first opened, when it closed, when a device went away.
//
// The engine is 650 kB and loads on the first poll, not at page start. The
// database file sits in IndexedDB and is written after a change, not on a timer.
//
// createFacts() takes an engine, so the same code runs in Node for a test.
const KEEP_DAYS = 60;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS poll (id INTEGER PRIMARY KEY, at TEXT NOT NULL, total INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dev (
  ip TEXT PRIMARY KEY, name TEXT, mac TEXT,
  first_at TEXT NOT NULL, last_at TEXT NOT NULL,
  present INTEGER NOT NULL DEFAULT 1, away_at TEXT
);
CREATE TABLE IF NOT EXISTS port (
  ip TEXT NOT NULL, port INTEGER NOT NULL,
  first_at TEXT NOT NULL, last_at TEXT NOT NULL, open INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (ip, port)
);
CREATE TABLE IF NOT EXISTS event (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, ip TEXT NOT NULL,
  kind TEXT NOT NULL, port INTEGER, text TEXT
);
CREATE INDEX IF NOT EXISTS event_at ON event (at);
CREATE INDEX IF NOT EXISTS port_open ON port (open);
`;

const since = (days) => new Date(Date.now() - days * 86400000).toISOString();

function idbStore() {
  if (typeof indexedDB === 'undefined') return null;
  const NAME = 'netcraft-facts';
  const STORE = 'db';
  const ask = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const run = async (mode, work) => {
    const db = await ask();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const out = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(out && out.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  return {
    read: () => run('readonly', (s) => s.get('bytes')).catch(() => null),
    write: (bytes) => run('readwrite', (s) => s.put(bytes, 'bytes')).catch(() => null),

  };
}

export function createFacts({ initSqlJs = null, wasmPath = '', loaderPath = '', storage = null, keepDays = KEEP_DAYS } = {}) {
  let sql = null;
  let db = null;
  let loading = null;
  // One open at a time. Two callers that both start a database would each keep
  // their own copy, and the last one wins: the record then looks empty.
  let opening = null;
  let saving = null;
  let dirty = false;

  async function engine() {
    if (sql) return sql;
    if (!loading) {
      loading = (async () => {
        let factory = initSqlJs;
        if (!factory) {
          if (typeof window === 'undefined') throw new Error('the SQL engine needs a browser here');
          factory = window.initSqlJs;
          if (!factory) {
            await new Promise((resolve, reject) => {
              const s = document.createElement('script');
              s.src = loaderPath;
              s.onload = resolve;
              s.onerror = () => reject(new Error('the SQL engine did not load'));
              document.head.append(s);
            });
            factory = window.initSqlJs;
          }
        }
        if (!factory) throw new Error('the SQL engine did not load');
        sql = await factory({ locateFile: () => wasmPath });
        return sql;
      })().catch((err) => { loading = null; throw err; });
    }
    return loading;
  }

  const all = (query, params) => {
    const st = db.prepare(query);
    try {
      if (params) st.bind(params);
      const rows = [];
      while (st.step()) rows.push(st.getAsObject());
      return rows;
    } finally { st.free(); }
  };
  const one = (query, params) => all(query, params)[0] || {};

  async function open() {
    if (db) return db;
    if (!opening) {
      opening = (async () => {
        const S = await engine();
        let bytes = null;
        try { bytes = storage ? await storage.read() : null; } catch { bytes = null; }
        const made = bytes && bytes.length ? new S.Database(new Uint8Array(bytes)) : new S.Database();
        made.run(SCHEMA);
        db = made;
        return made;
      })().catch((err) => { opening = null; throw err; });
    }
    return opening;
  }

  // Write the file now. A page that closes should keep what it has.
  async function flush() {
    if (!db || !storage) return true;
    dirty = false;
    try { await storage.write(db.export()); return true; } catch { return false; }
  }

  function saveLater() {
    dirty = true;
    if (!storage || saving) return;
    saving = setTimeout(async () => {
      if (!dirty || !db) { saving = null; return; }
      dirty = false;
      try { await storage.write(db.export()); } catch { /* no room */ }
      saving = null;
      if (dirty) saveLater();
    }, 1500);
  }

  // One snapshot of the scan: the devices it knows and the ports that answer.
  // The record keeps what changed, not the same picture again.
  async function record({ at = new Date().toISOString(), devices = [] } = {}) {
    await open();
    const events = [];
    const list = (Array.isArray(devices) ? devices : [])
      .map((d) => ({ ip: String((d && d.ip) || '').trim(), name: String((d && d.name) || ''), mac: String((d && d.mac) || ''),
        ports: (Array.isArray(d && d.ports) ? d.ports : []).map(Number).filter((p) => p > 0 && p < 65536) }))
      .filter((d) => d.ip);
    if (!list.length && !all('SELECT 1 AS x FROM dev WHERE present = 1').length) return { events: 0, added: [] };
    // One line per poll. A poll time is written once, so two callers that ask
    // for the same poll do not make two lines.
    if (all('SELECT 1 AS x FROM poll WHERE at = ?', [at]).length) return { events: 0, at, same: true };

    db.run('BEGIN');
    try {
      db.run('INSERT INTO poll (at, total) VALUES (?, ?)', [at, list.length]);
      // Who answered in the poll before this one, before it is cleared.
      const wasPresent = new Set(all('SELECT ip FROM dev WHERE present = 1').map((r) => String(r.ip)));
      db.run('UPDATE dev SET present = 0');
      const seen = new Set();
      for (const d of list) {
        if (seen.has(d.ip)) continue;
        seen.add(d.ip);
        const before = one('SELECT present, name FROM dev WHERE ip = ?', [d.ip]);
        if (!Object.keys(before).length) {
          db.run('INSERT INTO dev (ip, name, mac, first_at, last_at, present) VALUES (?, ?, ?, ?, ?, 1)', [d.ip, d.name, d.mac, at, at]);
          events.push({ at, ip: d.ip, kind: 'first', text: d.name || d.ip });
        } else {
          db.run("UPDATE dev SET last_at = ?, present = 1, name = CASE WHEN ? <> '' THEN ? ELSE name END, away_at = NULL WHERE ip = ?",
            [at, d.name, d.name, d.ip]);
          if (!wasPresent.has(d.ip)) events.push({ at, ip: d.ip, kind: 'back', text: d.name || d.ip });
        }
        // Ports: a new one opens a row, a missing one closes it. A closed port
        // keeps the day it closed, so the card can name it later.
        const now = new Set(d.ports.map(String));
        for (const [port, open] of all('SELECT port, open FROM port WHERE ip = ?', [d.ip]).map((r) => [Number(r.port), Number(r.open)])) {
          if (now.has(String(port))) {
            if (!open) {
              db.run('UPDATE port SET open = 1, last_at = ? WHERE ip = ? AND port = ?', [at, d.ip, port]);
              events.push({ at, ip: d.ip, kind: 'open', port, text: `port ${port} opened` });
            }
            now.delete(String(port));
          } else if (open) {
            db.run('UPDATE port SET open = 0, last_at = ? WHERE ip = ? AND port = ?', [at, d.ip, port]);
            events.push({ at, ip: d.ip, kind: 'close', port, text: `port ${port} closed` });
          }
        }
        for (const port of now) {
          db.run('INSERT INTO port (ip, port, first_at, last_at, open) VALUES (?, ?, ?, ?, 1)', [d.ip, Number(port), at, at]);
          events.push({ at, ip: d.ip, kind: 'open', port: Number(port), text: `port ${port} opened` });
        }
      }
      for (const row of all('SELECT ip FROM dev WHERE present = 0 AND away_at IS NULL')) {
        if (seen.has(String(row.ip))) continue;
        db.run('UPDATE dev SET away_at = ? WHERE ip = ?', [at, row.ip]);
        events.push({ at, ip: row.ip, kind: 'away', text: 'device went away' });
      }
      // The lines go in the same transaction as the change they describe.
      for (const e of events) {
        db.run('INSERT INTO event (at, ip, kind, port, text) VALUES (?, ?, ?, ?, ?)',
          [e.at, e.ip, e.kind, e.port ?? null, e.text]);
      }
      db.run('DELETE FROM event WHERE at < ?', [since(keepDays)]);
      db.run('DELETE FROM poll WHERE at < ?', [since(keepDays)]);
      db.run('COMMIT');
    } catch (err) {
      try { db.run('ROLLBACK'); } catch { /* gone */ }
      throw err;
    }
    // A poll with no change is still a line, so the count of polls is true.
    saveLater();
    return { events: events.length, at };
  }

  async function summary() {
    await open();
    const num = (q, p) => Number(one(q, p).n || 0);
    return {
      polls: num('SELECT COUNT(*) AS n FROM poll'),
      devices: num('SELECT COUNT(*) AS n FROM dev'),
      openPorts: num('SELECT COUNT(*) AS n FROM port WHERE open = 1'),
      closedPorts: num('SELECT COUNT(*) AS n FROM port WHERE open = 0'),
      changes: num('SELECT COUNT(*) AS n FROM event WHERE at >= ?', [since(7)]),
      first: String(one('SELECT MIN(at) AS t FROM poll').t || ''),
      last: String(one('SELECT MAX(at) AS t FROM poll').t || ''),
    };
  }

  // One line per poll, newest first, with the count of changes at that time.
  // A poll that changed nothing is a line too, so "no change" is an answer and
  // not a gap.
  async function polls(limit = 20) {
    await open();
    return all(`SELECT p.at, p.total,
        (SELECT COUNT(*) FROM event e WHERE e.at = p.at) AS changes
      FROM poll p ORDER BY p.at DESC LIMIT ?`,
    [Math.max(1, Math.min(200, Number(limit) || 20))]);
  }

  async function recent(limit = 40) {
    await open();
    return all(`SELECT e.at, e.ip, e.kind, e.port, e.text, d.name
      FROM event e LEFT JOIN dev d ON d.ip = e.ip
      ORDER BY e.id DESC LIMIT ?`, [Math.max(1, Math.min(200, Number(limit) || 40))]);
  }

  // Every port that closed, newest first. The device card draws these as
  // hollow squares, so a person sees what stopped answering, and when.
  async function closed(limit = 600) {
    await open();
    return all('SELECT ip, port, last_at FROM port WHERE open = 0 ORDER BY last_at DESC LIMIT ?',
      [Math.max(1, Math.min(2000, Number(limit) || 600))]);
  }

  // Clear the port history of one device: the closed ports and the open and
  // close lines. A scan can fill the record again on the next change.
  async function forgetPorts(ip) {
    await open();
    const key = String(ip || '');
    if (!key) return 0;
    const rows = all('SELECT port FROM port WHERE ip = ? AND open = 0', [key]);
    db.run("DELETE FROM port WHERE ip = ? AND open = 0", [key]);
    db.run("DELETE FROM event WHERE ip = ? AND kind IN ('open', 'close')", [key]);
    saveLater();
    return rows.length;
  }

  // The devices that are away now, and the ports that closed most recently.
  async function openNow() {
    await open();
    return {
      away: all('SELECT ip, name, away_at FROM dev WHERE present = 0 ORDER BY away_at DESC LIMIT 20'),
      closed: all('SELECT ip, port, last_at FROM port WHERE open = 0 ORDER BY last_at DESC LIMIT 20'),
      newPorts: all('SELECT ip, port, first_at FROM port WHERE first_at >= ? ORDER BY first_at DESC LIMIT 20', [since(7)]),
    };
  }

  async function run(text) {
    await open();
    const query = String(text || '').trim();
    if (!query) return [];
    // The window may change rows and add a table of its own. It may not take a
    // table away: the record has one owner, and a lost table loses history.
    if (/^\s*(drop|alter|detach)\b/i.test(query)) {
      throw new Error('the tables of the record are fixed; DROP and ALTER are not allowed');
    }
    const out = db.exec(query);
    if (!/^\s*(select|with|pragma|explain)/i.test(query)) {
      // The schema is checked again in case a statement touched it.
      db.run(SCHEMA);
      saveLater();
    }
    return out.map((r) => ({ columns: r.columns, values: r.values }));
  }

  async function clear() {
    await open();
    db.run('DELETE FROM event; DELETE FROM port; DELETE FROM dev; DELETE FROM poll;');
    db.run('VACUUM');
    await flush();
    return true;
  }

  const bytes = async () => { await open(); return db.export(); };

  return { open, record, summary, polls, recent, closed, forgetPorts, openNow, run, clear, bytes, flush };
}

export const facts = createFacts({
  wasmPath: new URL('../assets/sqljs/sql-wasm.wasm', import.meta.url).href,
  loaderPath: new URL('../assets/sqljs/sql-wasm.js', import.meta.url).href,
  storage: idbStore(),
});
