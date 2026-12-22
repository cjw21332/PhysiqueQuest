import { createConnection, Types, type Connection } from 'mongoose';
import { AnalyticsService } from '../src/analytics/analytics.service.js';
import { Nutrition, NutritionSchema } from '../src/nutrition/schemas/nutrition.schema.js';
import { WorkoutSession, WorkoutSessionSchema } from '../src/workouts/schemas/workout-session.schema.js';

// Runs the pipelines on a disposable local server only: ANALYTICS_TEST_MONGO=mongodb://127.0.0.1:<port>
const url = process.env.ANALYTICS_TEST_MONGO ?? '';
describe.skipIf(!/^mongodb:\/\/127\.0\.0\.1:\d+$/.test(url))('analytics pipelines on MongoDB', () => {
  let db: Connection, service: AnalyticsService;
  const owner = new Types.ObjectId(), other = new Types.ObjectId(), ago = (days: number) => new Date(Date.now() - days * 86_400_000);
  const set = (exerciseId: string, index: number, rest: object) => ({ setId: `${exerciseId}:${index}`, exerciseId, setIndex: index, reps: 10, loadKg: 60, status: 'completed', source: 'manual', setType: 'normal', ...rest });
  const session = (userId: Types.ObjectId, days: number, sets: object[], rest: object = {}) => ({ userId, exerciseIds: ['bench'], startedAt: ago(days), endedAt: ago(days), timezone: 'UTC', status: 'completed', exercises: [{ exerciseId: 'bench', name: 'Bench press' }, { exerciseId: 'personal-1', name: 'My move' }], sets, ...rest });

  beforeAll(async () => {
    db = await createConnection(url, { dbName: 'analytics_spec' }).asPromise();
    await db.dropDatabase();
    const workouts = db.model(WorkoutSession.name, WorkoutSessionSchema), nutrition = db.model(Nutrition.name, NutritionSchema);
    await workouts.init();
    await workouts.collection.insertMany([
      session(owner, 1, [set('bench', 0, { setType: 'warmup', loadKg: 20 }), set('bench', 1, {}), set('bench', 2, { reps: 1, loadKg: 85 }), set('bench', 3, { reps: 20, loadKg: 70 }), set('bench', 4, { status: 'skipped' }), set('personal-1', 0, { reps: 0, loadKg: undefined, durationSeconds: 40 })]),
      session(owner, 9, [set('bench', 0, {})]),
      session(owner, 1, [set('bench', 0, {})], { origin: 'recorded-set' }),
      session(owner, 1, [set('bench', 0, {})], { status: 'active' }),
      session(other, 1, [set('bench', 0, { loadKg: 500 })]),
    ] as any[]);
    await db.collection('exercisedb_catalog').insertOne({ exerciseId: 'bench', targetMuscles: ['pectorals'] });
    await db.collection('personal_exercises').insertMany([{ userId: owner, exerciseId: 'personal-1', targetMuscle: 'Core' }, { userId: other, exerciseId: 'personal-1', targetMuscle: 'Chest' }]);
    const date = (days: number) => ago(days).toISOString().slice(0, 10);
    await nutrition.collection.insertOne({ userId: owner, water: [], meals: [{ date: date(1), calories: 500, protein: 50, carbs: 50, fat: 0 }, { date: date(1), calories: 100, protein: null, carbs: 0, fat: 0 }, { date: date(9), calories: 900, protein: 10, carbs: 10, fat: 10 }] } as any);
    service = new AnalyticsService(workouts as any, nutrition as any);
  });
  afterAll(async () => { await db?.dropDatabase(); await db?.close(); });

  it('strength: working sets of this user, singles as their own maximum, high reps left out of the estimate', async () => {
    const { exercises } = await service.strength(String(owner), '7D', 'UTC');
    const bench = exercises.find(row => row.exerciseId === 'bench')!;
    expect(bench).toMatchObject({ name: 'Bench press', days: 1, bestOneRepMaxKg: 85, previousBestOneRepMaxKg: 80 });
    expect(bench.points).toEqual([expect.objectContaining({ topLoadKg: 85, estimatedOneRepMaxKg: 85, maxReps: 20, totalReps: 31 })]);
  });
  it('training: volume, muscles, timed holds and sessions', async () => {
    const result = await service.training(String(owner), '7D', 'UTC');
    expect(result.totals).toEqual({ volumeKg: 2085, sets: 4, sessions: 1 });
    expect(result.previous).toEqual({ volumeKg: 600, sets: 1, sessions: 1 });
    expect(result.muscles.map(row => [row.muscle, row.sets, row.estimated])).toEqual([['Chest', 3, false], ['Core', 1, false]]);
  });
  it('nutrition: known values, incomplete meals and the previous period', async () => {
    const result = await service.nutrition(String(owner), '7D', 'UTC');
    expect(result).toMatchObject({ averageCalories: 600, previousAverageCalories: 900, incompleteMeals: 1, loggedDays: 1 });
    expect(result.split.map(row => row.share)).toEqual([50, 50, 0]);
  });
  it('a new user gets empty series from every endpoint', async () => {
    const id = String(new Types.ObjectId());
    expect((await service.strength(id)).exercises).toEqual([]);
    expect((await service.training(id)).buckets).toHaveLength(30);
    expect((await service.nutrition(id)).averageCalories).toBeNull();
  });
  it('uses the user and end-date index', async () => {
    const plan = await db.collection('workout_sessions').find({ userId: owner, status: 'completed', endedAt: { $gte: ago(30) } }).explain('queryPlanner');
    expect(JSON.stringify(plan)).toContain('userId_1_status_1_endedAt_-1');
  });
});
