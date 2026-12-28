import { getCurrentUser } from './auth';
import { api, ApiRequestError, getApiBaseUrl } from './api';

export type PersonalExercise = { _id: string; name: string; targetMuscle: string; equipment: string; pose: 'missing' };
export const primaryEquipment = ['Bodyweight', 'Barbell', 'Dumbbells', 'Kettlebell', 'Cable', 'Machine', 'Smith machine', 'EZ bar', 'Pull-up bar', 'Resistance bands'];
export const muscleGroups = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Full body'];

function storageKey() {
  const user = getCurrentUser();
  if (!user?.id) throw new Error('Sign in to manage your exercises.');
  return `physiquequest-personal-exercises:${encodeURIComponent(getApiBaseUrl())}:${encodeURIComponent(user.id)}`;
}
const valid = (item: any): item is PersonalExercise => item && typeof item._id === 'string' && item._id.startsWith('personal-') && typeof item.name === 'string' && typeof item.targetMuscle === 'string' && typeof item.equipment === 'string' && item.pose === 'missing';
export function readPersonalExercises(): PersonalExercise[] {
  const raw = localStorage.getItem(storageKey());
  if (!raw) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error('Your saved exercises could not be read.');
  return value.filter(valid);
}

// Changes made on the device (often offline) wait here until the account has them:
// ids to upload and ids to delete. The device list stays usable the whole time.
// deviceOnly: ids the account refused (e.g. over its limit); they stay on this device and are not retried.
type Pending = { upserts: string[]; deletes: string[]; deviceOnly?: string[] };
const pendingKey = () => `${storageKey()}:pending`;
function readPending(): Pending {
  try {
    const raw = localStorage.getItem(pendingKey());
    // Exercises saved before account sync existed have no queue yet: upload them all once.
    if (raw === null) return { upserts: readPersonalExercises().map(item => item._id), deletes: [], deviceOnly: [] };
    const value = JSON.parse(raw);
    const ids = (list: unknown) => Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string' && id.startsWith('personal-')).slice(0, 500) : [];
    return { upserts: ids(value?.upserts), deletes: ids(value?.deletes), deviceOnly: ids(value?.deviceOnly) };
  } catch { return { upserts: [], deletes: [], deviceOnly: [] }; }
}
const writePending = (pending: Pending) => localStorage.setItem(pendingKey(), JSON.stringify(pending));
const writeList = (items: PersonalExercise[]) => {
  localStorage.setItem(storageKey(), JSON.stringify(items));
  window.dispatchEvent(new Event('physiquequest-personal-exercises-updated'));
};

export function savePersonalExercises(items: PersonalExercise[]) {
  const before = new Map(readPersonalExercises().map(item => [item._id, JSON.stringify(item)]));
  const pending = readPending();
  const changed = items.filter(item => before.get(item._id) !== JSON.stringify(item)).map(item => item._id);
  const removed = [...before.keys()].filter(id => !items.some(item => item._id === id));
  writeList(items);
  // An edited device-only exercise gets another upload attempt.
  writePending({ upserts: [...new Set([...pending.upserts.filter(id => !removed.includes(id)), ...changed])], deletes: [...new Set([...pending.deletes.filter(id => !changed.includes(id)), ...removed])], deviceOnly: (pending.deviceOnly ?? []).filter(id => !removed.includes(id) && !changed.includes(id)) });
  void syncPersonalExercises().catch(() => {});
}

let syncing: { key: string; done: Promise<void> } | null = null;
/** Sends device changes to the account, then keeps the account's list on the device. Safe to call often. */
export function syncPersonalExercises(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return Promise.resolve();
  if (!getCurrentUser()?.token) return Promise.resolve();
  // Everything below belongs to this account; it stops the moment someone else is signed in.
  const mine = storageKey();
  if (syncing?.key === mine) return syncing.done;
  const switched = () => getCurrentUser()?.id === undefined || storageKey() !== mine;
  const done = (async () => {
    // A change the server rejects (bad data, over the limit) can never succeed; drop it so it cannot block the rest.
    const send = (request: Promise<unknown>, id: string) => request.catch(error => {
      if (switched() || !(error instanceof ApiRequestError && error.statusCode < 500)) throw error;
      const now = readPending(); writePending({ ...now, deviceOnly: [...new Set([...(now.deviceOnly ?? []), id])] });
    });
    for (const id of readPending().deletes) {
      await send(api.deletePersonalExercise(id), id);
      if (switched()) return;
      const now = readPending(); writePending({ ...now, deletes: now.deletes.filter(other => other !== id) });
    }
    for (const id of readPending().upserts) {
      const item = readPersonalExercises().find(row => row._id === id);
      if (item) await send(api.savePersonalExercise(item), id);
      if (switched()) return;
      // Edited again while uploading: keep it queued for the next sync.
      const current = readPersonalExercises().find(row => row._id === id);
      if (!item || JSON.stringify(current) === JSON.stringify(item)) { const now = readPending(); writePending({ ...now, upserts: now.upserts.filter(other => other !== id) }); }
    }
    // Forced: another tab may have added one that the copy held here does not have yet.
    const server = (await api.getPersonalExercises(true)).items.filter(valid);
    if (switched()) return;
    const pending = readPending();
    // Anything still queued (a failed or newer edit) wins over the account copy until it uploads.
    const queued = readPersonalExercises().filter(item => pending.upserts.includes(item._id) || pending.deviceOnly?.includes(item._id));
    writeList([...server.filter(item => !pending.deletes.includes(item._id) && !queued.some(row => row._id === item._id)), ...queued]);
    writePending(pending);
  })().finally(() => { if (syncing?.done === done) syncing = null; });
  syncing = { key: mine, done };
  return done;
}
