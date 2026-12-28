// GET /home's work, run inside MongoHolder. Each resource is the body its own GET route answers.
import { EJSON, ObjectId } from 'bson';
import type { Collection, Db, Doc } from '../db';
import type { Env } from '../env';
import { HttpError, httpError } from '../auth/http';
import { activityState } from '../activity/service';
import { leaderboardService, leaderboardWeek, type LeaderboardPeriod } from '../leaderboard/service';
import { readProfile } from '../routes/profile';
import { readSettings } from '../routes/settings';
import { readNutrition } from '../routes/nutrition';
import { readNotifications } from '../routes/notifications';
import { activeFrom, allWorkouts, validZone, workoutsFrom, workoutSummary } from '../routes/workouts';
import { EXERCISE_LIST, listPersonalExercises, listPrograms, PROGRAM_LIST } from '../routes/coach-data';
import { ALL_PROGRESS, listAllProgress, METRICS } from '../routes/progress';

/** Bump when the shape of the answer changes, so phones drop what they saved. */
const SHAPE = 1;

/** The caller's small documents, read in one operation (each was its own); the loaders below still ask for them by collection. */
const BUNDLE: Record<string, { filter?: Doc; sort?: Doc; limit?: number }> = {
  profiles: { limit: 1 }, settings: { limit: 1 }, notifications: { limit: 1 }, activity: { limit: 1 },
  saved_programs: PROGRAM_LIST, personal_exercises: EXERCISE_LIST, progress_entries: ALL_PROGRESS,
};
async function readBundle(db: Db, owner: ObjectId): Promise<Record<string, Doc[]>> {
  const [user] = await db.collection('users').aggregate([
    { $match: { _id: owner } }, { $project: { createdAt: 1 } },
    ...Object.entries(BUNDLE).map(([from, { filter, sort, limit }]) => ({ $lookup: { from, as: from,
      pipeline: [{ $match: { userId: owner, ...filter } }, ...(sort ? [{ $sort: sort }] : []), ...(limit ? [{ $limit: limit }] : [])] } })),
  ]);
  if (!user) throw new Error('Account not found');
  return { ...user as Record<string, Doc[]>, users: [user] };
}

export async function homeAnswer(db: Db, env: Env, userId: string, timezone: string | null, generation: number, known: string | null, boards = leaderboardService(db)): Promise<string> {
  const owner = new ObjectId(userId);
  // Every app open renews the sign-in, which is a fenced write too: only writes the app could show count.
  const writeVersion = async () => {
    const row = await db.collection('account_lifecycle').findOne({ _id: owner }, { projection: { writeVersion: 1, unseenWrites: 1 } });
    return ((row?.writeVersion as number | undefined) ?? 0) - ((row?.unseenWrites as number | undefined) ?? 0);
  };
  const zone = timezone && validZone(timezone) ? timezone : 'UTC';
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
  // The ranker week turns over at UTC midnight on Mondays with no write of the user's own. Read before building.
  const week = leaderboardWeek();
  // The badges show the all-time rank, which other people's saves move.
  const allTime = boards.get(userId, 'all');
  const [before, rank] = await Promise.all([writeVersion(), allTime.then(board => board.self.rank, () => 'unknown')]);
  const stamp = (writes: number) => [SHAPE, userId, writes, rank, day, week, timezone ?? ''].join('.');
  if (known === stamp(before)) return JSON.stringify({ version: known, unchanged: true });

  // Building can write through the fence itself (quest chain, first notifications list).
  let ownWrites = 0, partial = false;
  const noticed = async <T>(work: Promise<T>) => { try { return await work; } catch (error) { partial = true; throw error; } };
  const bundle = noticed(readBundle(db, owner));
  // The activity needs parts of the nutrition document the nutrition answer needs whole.
  let nutrition: Promise<unknown> | undefined;
  const counted: Db = {
    // activityState swallows some failed reads and answers a poorer activity, so failures are noticed here.
    collection: name => new Proxy(db.collection(name), {
      get: (target, method: keyof Collection) => (...args: unknown[]) => {
        const run = (...a: unknown[]) => noticed((target as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method](...a));
        if (method === 'findOne' && name === 'nutrition') return nutrition ??= run({ userId: owner });
        if (method === 'findOne' && (name in BUNDLE || name === 'users')) return bundle.then(own => own[name][0] ?? null);
        if (method === 'find' && name in BUNDLE) return bundle.then(own => own[name]);
        return run(...args);
      },
    }),
    fenced: async (id, expected, ops) => {
      const result = await db.fenced(id, expected, ops);
      if (result.ok && id === userId) ownWrites++;
      return result;
    },
  };
  const leaderboard = {
    ensureRankerWeek: () => noticed(boards.ensureRankerWeek()),
    get: (id: string, period: LeaderboardPeriod, capture?: boolean) => noticed(period === 'all' ? allTime : boards.get(id, period, capture)),
  };
  const sessions = allWorkouts(counted, owner), summary = workoutSummary(counted, owner, zone), progress = listAllProgress(counted, userId);
  for (const shared of [bundle, sessions, summary, progress]) shared.catch(() => undefined); // each loader below reports it
  const loaders: Record<string, () => Promise<unknown>> = {
    profile: () => readProfile(counted, env, userId),
    settings: () => readSettings(counted, userId),
    nutrition: () => readNutrition(counted, userId),
    notifications: () => readNotifications(counted, userId, generation),
    // Same EJSON round trip as activityState's RPC, which turns undefined fields into null.
    activity: async () => EJSON.parse(EJSON.stringify(await activityState(counted, userId, timezone ?? undefined, generation, { leaderboard, sessions, ...(timezone === zone ? { summary } : {}) }), { relaxed: false }), { relaxed: true }),
    'workout-summary': async () => {
      if (!validZone(timezone ?? 'UTC')) throw httpError(400, 'Timezone is invalid');
      return summary;
    },
    workouts: async () => workoutsFrom((await sessions).slice(0, 100)),
    'saved-programs': () => listPrograms(counted, userId),
    'personal-exercises': () => listPersonalExercises(counted, userId),
    'active-workout': async () => activeFrom((await sessions).find(session => session.origin !== 'recorded-set')),
    ...Object.fromEntries(METRICS.map(metric => [`progress:${metric}`, async () => (await progress)[metric]])),
  };
  const resources: Record<string, unknown> = {};
  await Promise.all(Object.entries(loaders).map(async ([key, load]) => {
    try { resources[key] = await load(); } catch (error) {
      if (error instanceof HttpError) return;
      partial = true;
      console.error('home resource failed', key, error instanceof Error ? error.name : 'unknown');
    }
  }));

  // A write that is not ours may be missing from what was just read: answer the older version so the next call is full.
  const after = await writeVersion();
  const version = stamp(after === before + ownWrites ? after : before);
  // A version that never matches, so a passing failure is asked for again.
  return JSON.stringify({ version: partial ? `${version}.partial` : version, resources });
}
