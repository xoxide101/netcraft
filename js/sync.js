// Live sync with the optional WBCraft server (node server.js).
//
// The app is local-first: if no server answers /api/health, this module does
// nothing and the board stays a file in this browser. With a server, every
// local change is merged (3-way, by board and item id) and remote changes are
// pulled over server-sent events, so browsers, the CLI and agents share boards.

// The app may be served from a sub-folder (say /craft/wbcraft/), so the API is
// looked up beside the page rather than at the site root.
const API_BASE = new URL('api/', location.href);
const apiUrl = (route) => new URL(route, API_BASE).toString();

export function startSync({ getBoards, applyRemote, onStatus } = {}) {
  const setStatus = (name) => {
    try {
      onStatus?.(name);
    } catch {
      /* a status badge should never break saving */
    }
  };

  let live = false;
  let lastRev = -1;
  let baseRev = 0;
  let dirty = false;
  let changes = 0;
  let pushing = false;
  let pulling = false;
  let pushTimer = 0;
  let disposed = false;

  const boardsNow = () => (typeof getBoards === 'function' ? getBoards() : []);

  async function request(route, options = {}, timeout = 6000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      return await fetch(route, { cache: 'no-store', signal: controller.signal, ...options });
    } finally {
      clearTimeout(timer);
    }
  }

  function schedule(ms = 350) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      push();
    }, ms);
  }

  function markDirty() {
    dirty = true;
    changes += 1;
    if (live) schedule();
  }

  async function push() {
    if (!live || pushing || disposed) return;
    pushing = true;
    const sent = changes;
    try {
      const res = await request(apiUrl('state'), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ baseRev, boards: boardsNow() }),
      });
      if (!res.ok) throw new Error(`push ${res.status}`);
      const remote = await res.json();
      const rev = Number(remote.rev);
      if (Number.isFinite(rev)) {
        lastRev = rev;
        baseRev = rev;
      }
      // An edit made while this push was in flight was not in the body we
      // sent: keep it dirty so the pull cannot overwrite it and push again.
      if (changes === sent) dirty = false;
      else schedule(0);
      setStatus('live');
      if (!pulling) pull(true);
    } catch {
      setStatus('offline');
      if (!disposed) schedule(2500);
    } finally {
      pushing = false;
    }
  }

  async function pull(force = false) {
    if (!live || pulling || disposed) return;
    if (dirty && !force) {
      schedule();
      return;
    }
    pulling = true;
    const seen = changes;
    try {
      const res = await request(apiUrl('state'));
      if (!res.ok) throw new Error(`pull ${res.status}`);
      const remote = await res.json();
      const rev = Number(remote.rev);
      if (Number.isFinite(rev)) {
        lastRev = rev;
        baseRev = rev;
      }
      if (!dirty && changes === seen) applyRemote?.(remote);
      setStatus('live');
    } catch {
      setStatus('offline');
    } finally {
      pulling = false;
    }
  }

  function connect() {
    if (typeof EventSource !== 'function' || disposed) return;
    const events = new EventSource(apiUrl('events'));
    events.addEventListener('open', () => setStatus('live'));
    events.addEventListener('rev', (event) => {
      let rev = 0;
      try {
        rev = Number(JSON.parse(event.data).rev) || 0;
      } catch {
        /* a heartbeat or a malformed frame is not worth a status change */
      }
      setStatus('live');
      if (rev > lastRev) pull();
    });
    events.onerror = () => setStatus('offline');
  }

  async function boot() {
    if (typeof fetch !== 'function' || !String(location.protocol).startsWith('http')) {
      setStatus('local');
      return;
    }
    // Avoid noisy 404 probes on static hosts (port 80/443) unless ?sync=1 or a custom dev/sync port is active
    const params = new URLSearchParams(location.search);
    const wantsSync =
      params.get('sync') === '1' ||
      params.get('live') === '1' ||
      (location.port && location.port !== '80' && location.port !== '443');
    if (!wantsSync) {
      setStatus('local');
      return;
    }
    try {
      const health = await request(apiUrl('health'), {}, 1600);
      if (!health.ok) throw new Error('no api');
      const info = await health.json();
      if (info?.name !== 'wbcraft') throw new Error('not wbcraft');
      lastRev = Number(info.rev) || 0;
      baseRev = lastRev;
    } catch {
      setStatus('local');
      return;
    }

    live = true;
    connect();
    try {
      const res = await request(apiUrl('state'));
      const remote = await res.json();
      lastRev = Number(remote.rev) || 0;
      baseRev = lastRev;
      if (Array.isArray(remote.boards) && remote.boards.length) {
        applyRemote?.(remote);
      } else {
        dirty = true;
        await push();
      }
      setStatus('live');
    } catch {
      setStatus('offline');
    }
  }

  boot();

  window.addEventListener('beforeunload', () => {
    disposed = true;
  });

  return {
    markDirty,
    pushNow: push,
    refresh: () => pull(true),
    isLive: () => live,
    rev: () => lastRev,
  };
}
