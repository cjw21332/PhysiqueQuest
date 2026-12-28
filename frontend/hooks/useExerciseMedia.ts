'use client';
import { useEffect, useReducer } from 'react';
import { api } from '../lib/api';
import { cachedExercise, saveExercises } from '../lib/exerciseCatalogDb';
import { prepareExerciseCatalog } from '../lib/prepareExerciseCatalog';
import gifFallbacks from '../lib/exerciseGifFallbacks.json';
import { useBackendConnection } from './useBackendConnection';

const fallbacks = gifFallbacks as Record<string, { url: string; relation: string }>;
// Kept for the app session, so each exercise is looked up once however often the page opens.
const known = new Map<string, string | undefined>();
const pending = new Map<string, Promise<void>>();
/** At most three requests at a time. */
const lanes: Promise<unknown>[] = [Promise.resolve(), Promise.resolve(), Promise.resolve()];
let turn = 0;
let library: Promise<unknown> | undefined;
/** The app downloads the whole library at the first open, so a missing exercise waits for that (8 s at most) instead of asking on its own. */
const libraryReady = () => library ??= Promise.race([prepareExerciseCatalog().catch(() => {}), new Promise(resolve => setTimeout(resolve, 8000))]);

async function find(id: string, online: boolean) {
  const exact = fallbacks[id]?.relation === 'exact' ? fallbacks[id].url : undefined;
  const saved = await cachedExercise(id).catch(() => null);
  if (saved || exact || id.startsWith('personal-')) { known.set(id, saved?.gifUrl || exact); return; }
  // Not marked as known, so it is looked up again once the phone is back online.
  if (!online) return;
  await libraryReady();
  const arrived = await cachedExercise(id).catch(() => null);
  if (arrived) { known.set(id, arrived.gifUrl); return; }
  const lane = turn++ % lanes.length;
  const request = lanes[lane].then(() => api.getExercise(id)).then(record => {
    known.set(id, record?.gifUrl || undefined);
    if (record) void saveExercises([record]).catch(() => {});
  }, () => { known.set(id, undefined); });
  lanes[lane] = request;
  await request;
}

/** Demo address per exercise id: from the phone's saved library first, then the network. Never blocks the page. */
export function useExerciseMedia(ids: string[]): Record<string, string | undefined> {
  const online = useBackendConnection();
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const key = JSON.stringify([...new Set(ids.filter(Boolean))]);
  useEffect(() => {
    let active = true;
    for (const id of JSON.parse(key) as string[]) {
      if (known.has(id)) continue;
      let lookup = pending.get(id);
      if (!lookup) { lookup = find(id, online).finally(() => pending.delete(id)); pending.set(id, lookup); }
      void lookup.then(() => { if (active && known.get(id)) refresh(); });
    }
    return () => { active = false; };
  }, [key, online]);
  return Object.fromEntries(ids.map(id => [id, known.get(id)]));
}
