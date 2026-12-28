export const DEVICE_CACHE_STORAGE_KEY = 'physiquequest-device-cache-v1';
const RESOURCES = ['profile', 'settings', 'nutrition', 'activity', 'coach', 'notifications', 'progress:weight', 'progress:chest', 'progress:waist', 'progress:arms', 'progress:benchPress', 'workouts', 'workout-summary', 'exercise-library', 'saved-programs', 'analytics:strength:7D', 'analytics:strength:30D', 'analytics:strength:90D', 'analytics:strength:1Y', 'analytics:training:7D', 'analytics:training:30D', 'analytics:training:90D', 'analytics:training:1Y', 'analytics:nutrition:7D', 'analytics:nutrition:30D', 'analytics:nutrition:90D', 'analytics:nutrition:1Y', 'personal-exercises', 'active-workout'];
const MAX_BYTES = 512_000;
/** What GET /home answers for; its version is only worth sending while all of these are on the device. */
export const HOME_KEYS = ['profile', 'settings', 'nutrition', 'notifications', 'activity', 'workout-summary', 'workouts', 'saved-programs', 'personal-exercises', 'active-workout', 'progress:weight', 'progress:chest', 'progress:waist', 'progress:arms', 'progress:benchPress'];

// One bounded snapshot for the last account. Server responses remain authoritative.
export function createDeviceCache({ context, storage, now = Date.now, validate = () => true }) {
  let active = null;
  let entries = {};
  let version;
  const listeners = new Set();
  const notify = () => { for (const listener of listeners) listener(); };
  const same = value => {
    const current = context();
    return value && current?.scope === value.scope && current.session === value.session;
  };
  const usable = (_key, entry) => entry && typeof entry.savedAt === 'number'
    && now() >= entry.savedAt
    && (entry.data === null ? _key === 'active-workout' : typeof entry.data === 'object') && validate(_key, entry.data);
  const activate = () => {
    const current = context();
    if (current?.scope === active?.scope && current?.session === active?.session) return current;
    active = current;
    entries = {};
    version = undefined;
    if (current) {
      try {
        const raw = storage()?.getItem(DEVICE_CACHE_STORAGE_KEY) ?? 'null';
        const snapshot = raw.length * 2 <= MAX_BYTES * RESOURCES.length + 4096 ? JSON.parse(raw) : null;
        if (snapshot?.version === 1 && snapshot.scope === current.scope) {
          for (const key of RESOURCES) {
            const entry = snapshot.entries?.[key];
            if (usable(key, entry)) entries[key] = { data: entry.data, savedAt: entry.savedAt, revision: 0 };
          }
          if (typeof snapshot.homeVersion === 'string') version = snapshot.homeVersion;
        }
      } catch { /* Storage is optional, including damaged or unavailable storage. */ }
    }
    return current;
  };
  const persist = () => {
    try {
      const saved = {};
      for (const key of RESOURCES) {
        const entry = entries[key];
        if (usable(key, entry) && JSON.stringify(entry.data).length * 2 <= MAX_BYTES) {
          saved[key] = { data: entry.data, savedAt: entry.savedAt };
        }
      }
      const write = () => Object.keys(saved).length
        ? storage()?.setItem(DEVICE_CACHE_STORAGE_KEY, JSON.stringify({ version: 1, scope: active.scope, entries: saved, ...(version && HOME_KEYS.every(key => saved[key]) && { homeVersion: version }) }))
        : storage()?.removeItem(DEVICE_CACHE_STORAGE_KEY);
      try { write(); }
      catch {
        // Device storage is full: the exercise library is the largest entry and can be downloaded again,
        // so drop it rather than lose every other screen's offline copy.
        delete saved['exercise-library'];
        write();
      }
    } catch { /* Quota or storage restrictions must not turn a successful save into an error. */ }
  };
  const get = key => {
    activate();
    let entry = entries[key] ?? {};
    if (entry.data !== undefined && !usable(key, entry)) {
      entry = entries[key] = { revision: (entry.revision ?? 0) + 1 };
      if (active) persist();
    }
    return { data: usable(key, entry) ? entry.data : undefined, savedAt: entry.savedAt, refreshing: Boolean(entry.pending), error: entry.error ?? '' };
  };
  const publish = (key, data) => {
    if (!RESOURCES.includes(key)) throw new Error('Resource is not allowed in the device cache');
    if (!activate()) return;
    version = undefined; // Newer than the saved version until a home answer says otherwise.
    entries[key] = { ...entries[key], data, savedAt: now(), confirmedAt: now(), revision: (entries[key]?.revision ?? 0) + 1, error: '' };
    persist();
    notify();
  };
  const invalidate = key => {
    activate();
    version = undefined;
    entries[key] = { revision: (entries[key]?.revision ?? 0) + 1 };
    persist();
    notify();
  };
  const invalidateExternal = keys => {
    if (!activate()) return;
    let changed = false;
    // The active workout changes with the history, and other tabs only announce the latter.
    for (const key of new Set(keys.includes('workouts') ? [...keys, 'active-workout'] : keys)) {
      if (!RESOURCES.includes(key)) continue;
      entries[key] = { revision: (entries[key]?.revision ?? 0) + 1 };
      changed = true;
    }
    // The other tab already wrote its snapshot; do not overwrite it with ours.
    if (changed) { version = undefined; notify(); }
  };
  const clear = () => {
    active = null;
    entries = {};
    version = undefined;
    try { storage()?.removeItem(DEVICE_CACHE_STORAGE_KEY); } catch { /* Logout must complete even when storage is unavailable. */ }
    notify();
  };
  const fetch = (key, load, force = false) => {
    if (!RESOURCES.includes(key)) return Promise.reject(new Error('Unknown cached resource'));
    const owner = activate();
    if (!owner) return Promise.reject(new Error('Sign in to load your saved data.'));
    const entry = entries[key] ?? (entries[key] = { revision: 0 });
    if (entry.pending) return entry.pending;
    if (!force && usable(key, entry) && entry.confirmedAt && now() - entry.confirmedAt < 60_000) return Promise.resolve(entry.data);
    const revision = entry.revision;
    const request = Promise.resolve().then(load).then(data => {
      if (!validate(key, data)) throw new Error('Some information could not be loaded. Please try again.');
      if (same(owner) && entries[key]?.revision === revision) {
        // The held copy handed back: the server says it is still current.
        if (data === entries[key].data) Object.assign(entries[key], { savedAt: now(), confirmedAt: now(), error: '' });
        else publish(key, data);
      }
      return data;
    }).catch(error => {
      if (same(owner) && entries[key]?.revision === revision) {
        entries[key].error = error instanceof Error ? error.message : 'Could not update saved data.';
      }
      throw error;
    }).finally(() => {
      if (same(owner) && entries[key]?.pending === request) {
        delete entries[key].pending;
        notify();
      }
    });
    entry.pending = request;
    entry.error = '';
    notify();
    return request;
  };
  const revision = key => { activate(); return entries[key]?.revision ?? 0; };
  const homeVersion = () => { activate(); return version && HOME_KEYS.every(key => usable(key, entries[key])) ? version : undefined; };
  const setHomeVersion = value => { if (activate()) { version = value; persist(); } };
  return { revision, homeVersion, setHomeVersion, get, publish, invalidate, invalidateExternal, fetch, clear, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
}
