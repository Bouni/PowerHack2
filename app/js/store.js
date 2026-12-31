// Local persistence: snapshots ("history") in IndexedDB, preferences in localStorage.
// Nothing ever leaves the browser.

const DB_NAME = 'powerhack';
const STORE = 'snapshots';

let dbPromise;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      s.createIndex('device', 'device');
      s.createIndex('time', 'time');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const s = t.objectStore(STORE);
    let result;
    Promise.resolve(fn(s)).then((r) => (result = r));
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
  });
}

const reqP = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export const snapshots = {
  async add(snap) {
    return tx('readwrite', (s) => reqP(s.add(snap)));
  },
  async list() {
    const all = await tx('readonly', (s) => reqP(s.getAll()));
    return all.sort((a, b) => b.time - a.time);
  },
  async get(id) {
    return tx('readonly', (s) => reqP(s.get(id)));
  },
  async remove(id) {
    return tx('readwrite', (s) => reqP(s.delete(id)));
  },
};

/** Serialisable snapshot of everything read from a wheel. */
export function makeSnapshot({ values, systemType, productName, note = '' }) {
  const v = Object.fromEntries(values);
  const device = `${v['005?'] ?? 'unknown'}|${v['111?'] ?? ''}`;
  return {
    format: 'powerhack-snapshot',
    version: 1,
    time: Date.now(),
    device,
    systemType,
    productName,
    serviceId: v['005?'] ?? '',
    serial: v['111?'] ?? '',
    note,
    values: v,
  };
}

export function parseSnapshot(text) {
  const s = JSON.parse(text);
  if (s?.format !== 'powerhack-snapshot' || typeof s.values !== 'object') throw new Error('This is not a snapshot file.');
  delete s.id;
  return s;
}

// --------------------------------------------------------------------- prefs

const PREFS_KEY = 'powerhack.prefs';
const DEFAULTS = { level: 4, advanced: false, theme: 'dark', autoConnect: true, anyPort: false, timeout: 400, flashing: false };

export const prefs = {
  ...DEFAULTS,
  ...(() => {
    try {
      return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
    } catch {
      return {};
    }
  })(),
};

export function savePrefs(patch) {
  Object.assign(prefs, patch);
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}
