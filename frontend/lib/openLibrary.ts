import type { ExerciseCatalog, ExerciseDiscoveryQuery, ExerciseRecord } from './api';
import type { CatalogExercise } from '../../backend/src/pose-tracker/exercise-registry';
import { buildMatchIndex, matchExercise, type MatchIndex } from './exerciseMatch.ts';

/**
 * Open Exercises Dataset by Laurent Wu, CC BY 4.0 (https://github.com/laurentwu/open-exercises-dataset), beside the
 * exercises the library already had. It lives on the phone, so finding what a name means works offline.
 */
type Tracked = NonNullable<CatalogExercise['tracked']>;
type Open = { id: string; name: string; aliases?: string[]; equipment: string[]; primary: string[]; secondary: string[]; body: string[]; pattern: string; support: Tracked['support']; override?: Record<string, unknown>; steps: string[]; tips?: string[]; /** The same exercise in the older library. */ twin?: string };
type Data = { commit: string; /** Older ids whose own picture is gone: the open demo to show, and whether it is the same exercise. */ stand: Record<string, [string, 0 | 1]>; open: Open[]; more: [id: string, name: string, equipment: string][] };
const SOURCE = 'Open Exercises Dataset', PREFIX = 'open-';
export const CLOSEST = 'Closest demo: ';
/** Ids the app makes for exercises typed in a note, a program or My exercises; the server's library has never heard of them. */
export const isTypedId = (id: string) => /^(note|pq|custom|personal)[-_]/.test(id);
export const isOpenId = (id: string) => id.startsWith(PREFIX);

export type Library = {
  /** Exercises only this dataset has. */
  records: ExerciseRecord[];
  record: (id: string) => ExerciseRecord | null;
  /** Gives an older record whose picture is gone the open demo. */
  repair: (record: ExerciseRecord) => ExerciseRecord;
  /** Whether an id is a library exercise, not one named in a program or a note. */
  has: (id: string) => boolean;
  /** The library exercise a name means. `exact` is false for the closest one; `record` is missing when only the older library has it. */
  find: (name: string, equipment?: string, loose?: boolean) => { id: string; name: string; exact: boolean; record: ExerciseRecord | null } | null;
};

export function createLibrary(data: Data): Library {
  const host = process.env.NEXT_PUBLIC_EXERCISE_MEDIA_URL || `https://raw.githubusercontent.com/laurentwu/open-exercises-dataset/${data.commit}/media`;
  const media = (id: string) => `${host}/${id}.webp`;
  const toRecord = (row: Open): ExerciseRecord => ({
    _id: PREFIX + row.id, slug: PREFIX + row.id, name: row.name, group: row.body[0] ?? 'General', targetMuscle: row.primary[0] ?? 'General', equipment: row.equipment.join(' + '),
    bodyParts: row.body, equipments: row.equipment, targetMuscles: row.primary, secondaryMuscles: row.secondary,
    gifUrl: media(row.id), instructions: row.steps, checks: row.tips, source: SOURCE, tracked: { pattern: row.pattern, support: row.support, ...(row.override ? { override: row.override } : {}) },
  });
  const byOpen = new Map(data.open.map(row => [row.id, row])), older = new Map(data.more.map(row => [row[0], row]));
  let index: MatchIndex | undefined, records: ExerciseRecord[] | undefined;
  return {
    get records() { return records ??= data.open.filter(row => !row.twin).map(toRecord); },
    record(id) { const row = isOpenId(id) ? byOpen.get(id.slice(PREFIX.length)) : undefined; return row ? toRecord(row) : null; },
    repair(record) {
      const [id, exact] = Object.hasOwn(data.stand, record._id) ? data.stand[record._id] : [];
      return id ? { ...record, gifUrl: media(id), ...(exact ? {} : { demoNote: CLOSEST + byOpen.get(id)!.name }) } : record;
    },
    has: id => older.has(id) || isOpenId(id) && byOpen.has(id.slice(PREFIX.length)),
    find(name, equipment = '', loose = true) {
      index ??= buildMatchIndex([...data.open.map(row => ({ id: row.id, names: [row.name, ...(row.aliases ?? [])], equipment: row.equipment })), ...data.more.map(([id, title, tool]) => ({ id, names: [title], equipment: [tool] }))]);
      const match = matchExercise(index, name, equipment, loose);
      if (!match) return null;
      const row = byOpen.get(match.id);
      // The older library's id where both have it, so records and history stay in one place.
      return row ? { id: row.twin ?? PREFIX + row.id, name: row.name, exact: match.exact, record: toRecord(row) } : { id: match.id, name: older.get(match.id)![1], exact: match.exact, record: null };
    },
  };
}

let loading: Promise<Library> | undefined;
const FILE = '/open-exercises.json', CACHE = 'physiquequest-open-exercises-v1';
/** A file, not an import: a bundled JSON loads with every page. The last copy stays for the website offline; the phone app carries its own. */
async function load(): Promise<Data> {
  const cache = await globalThis.caches?.open(CACHE).catch(() => null);
  const response = await fetch(FILE, { credentials: 'omit' }).catch(() => null);
  if (response?.ok) { void cache?.put(FILE, response.clone()).catch(() => {}); return response.json(); }
  const saved = await cache?.match(FILE).catch(() => null);
  if (!saved) throw new Error('The exercise library could not load.');
  return saved.json();
}
/** Loaded on first use: about 220 KB on the wire. */
export const openLibrary = () => loading ??= load().then(createLibrary).catch(error => { loading = undefined; throw error; });

/** Gives each exercise that is in the library its library id, so its demo, guide, camera and history come with it. Names stay as written. */
export function linkToLibrary<T extends { days: { exercises: { exerciseId: string; name: string; equipment?: string }[] }[] }>(program: T, library: Library): T {
  return { ...program, days: program.days.map(day => {
    const used = new Set(day.exercises.map(row => row.exerciseId));
    return { ...day, exercises: day.exercises.map(row => {
      const id = library.has(row.exerciseId) ? undefined : library.find(row.name, row.equipment, false)?.id;
      if (!id || used.has(id)) return row;
      used.add(id);
      return { ...row, exerciseId: id };
    }) };
  }) };
}

const plain = (value = '') => value.toLowerCase().replace(/s$/, '');
const words = (value: string) => value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const matches = (row: ExerciseRecord, query: ExerciseDiscoveryQuery) => {
  const text = query.search ? [row.name, ...(row.bodyParts ?? []), ...(row.equipments ?? []), ...(row.targetMuscles ?? []), ...(row.secondaryMuscles ?? [])].join(' ').toLowerCase() : '';
  return (!query.search || words(query.search).every(word => text.includes(word))) && (!query.muscle || row.targetMuscle === query.muscle || row.group === query.muscle)
    && (!query.equipment || !!row.equipments?.some(item => plain(item) === plain(query.equipment))) && (!query.bodyPart || !!row.bodyParts?.includes(query.bodyPart))
    && (!query.target || !!row.targetMuscles?.includes(query.target)) && (!query.secondary || !!row.secondaryMuscles?.includes(query.secondary));
};

/** Exercises that fit a search in the open dataset, with the one the words mean first: "overhand dumbbell row" finds the bent-over row. */
export function searchOpen(library: Library, query: ExerciseDiscoveryQuery = {}): ExerciseRecord[] {
  const found = library.records.filter(row => matches(row, query));
  const { search, limit: _limit, page: _page, sort: _sort, ...filters } = query;
  const meant = search && words(search).length > 1 && !Object.values(filters).some(Boolean) ? library.find(search) : null;
  if (!meant?.record) return found;
  return [{ ...meant.record, _id: meant.id, slug: meant.id }, ...found.filter(row => row._id !== meant.id)];
}

/** Adds the open exercises after the server's last one, so paging runs through both. A picker (no page) gets the closest names first. */
export function withOpenExercises(result: ExerciseCatalog, library: Library, query: ExerciseDiscoveryQuery = {}): ExerciseCatalog {
  const limit = query.limit ?? 12, own = result.items.map(library.repair), known = new Set(own.map(row => row._id)), extra = searchOpen(library, query).filter(row => !known.has(row._id) && (isOpenId(row._id) || result.total <= limit));
  const total = result.total + extra.length, base = { ...result, total, pages: Math.ceil(total / limit) };
  if (query.page) return { ...base, items: [...own, ...extra.slice(Math.max(0, (query.page - 1) * limit - result.total), Math.max(0, query.page * limit - result.total))] };
  if (!query.search) return { ...base, items: [...own, ...extra].slice(0, limit) };
  const needle = query.search.trim().toLowerCase(), first = extra[0]?._id, rank = (row: ExerciseRecord) => row.name.toLowerCase() === needle ? 0 : row._id === first && words(needle).length > 1 ? 1 : 2 + row.name.length / 200;
  return { ...base, items: [...own, ...extra].sort((a, b) => rank(a) - rank(b)).slice(0, limit) };
}
