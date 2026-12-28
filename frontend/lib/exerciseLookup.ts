import type { ExerciseRecord } from './api';
import { catalogTrackingMap } from '../../backend/src/pose-tracker/catalog-tracking.generated';
import type { CatalogExercise } from '../../backend/src/pose-tracker/exercise-registry';
import { CLOSEST, isOpenId, isTypedId, openLibrary } from './openLibrary';

type Tracked = NonNullable<CatalogExercise['tracked']>;
type Named = { exerciseId: string; name: string; equipment?: string };
/**
 * What an exercise in a workout is in the library: its own record, or for one typed in a note or a program, the exercise
 * its name means. `fetchOlder` reads a record that only the older library has.
 */
export async function lookupExercise({ exerciseId, name, equipment = '' }: Named, fetchOlder: (id: string) => Promise<ExerciseRecord | null>): Promise<ExerciseRecord | null> {
  const library = await openLibrary();
  if (isOpenId(exerciseId) && library.has(exerciseId)) return library.record(exerciseId);
  const saved = async (id: string) => { const row = await fetchOlder(id); return row && library.repair(row); };
  if (library.has(exerciseId)) return saved(exerciseId);
  const own = isTypedId(exerciseId) ? null : await saved(exerciseId).catch(() => null);
  if (own) return own;
  const found = library.find(name, equipment);
  if (!found) return null;
  const record = found.record ?? await saved(found.id);
  return record && { ...record, ...(found.exact ? {} : { demoNote: record.demoNote ?? CLOSEST + found.name }) };
}

/** The row the camera reads its movement from, for any exercise: a library match first, then what the name says. */
export async function trackingRow({ exerciseId, name, equipment = '' }: Named, timed = false): Promise<CatalogExercise> {
  const row = { exerciseId, name, equipment };
  if (catalogTrackingMap[exerciseId]) return row;
  const library = await openLibrary(), found = isOpenId(exerciseId) ? library.record(exerciseId) : null, match = found ? null : library.find(name, equipment);
  const closest = (found ?? match?.record)?.tracked ?? (match ? catalogTrackingMap[match.id] as Tracked | undefined : undefined);
  let tracked = found || match?.exact ? closest : undefined;
  // For a loose match the written name knows the movement better; the closest exercise only fills in when it does not.
  if (!tracked) {
    const { classifyExercise } = await import('../../shared/exercisePatterns.mjs');
    const { pattern, override } = classifyExercise({ exerciseId, name, equipments: equipment ? [equipment] : [] });
    tracked = pattern === 'whole_body' && closest ? closest : { pattern, support: 'NOT_YET_VALIDATED', ...(override ? { override: { ...override } } : {}) };
  }
  // Prescribed in seconds: the camera times the hold whatever the closest movement is.
  if (timed && !/hold|timed|isometric/.test(tracked.pattern ?? '')) tracked = { pattern: 'timed_hold', support: 'NOT_YET_VALIDATED' };
  return { ...row, tracked };
}
