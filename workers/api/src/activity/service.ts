// Port of backend activity/activity.service.ts ActivityService.get (summary with the leaderboard and chain write,
// rankerView, saveChain) against the Worker's Db interface. It runs inside MongoHolder (src/holder.ts) for the same
// reason as the leaderboard: the work does not fit a Free-plan Worker request's 10 ms of CPU.
// The two marked blocks are verbatim copies of the backend file (test/activity.test.ts fails if one drifts).
import { ObjectId } from 'bson';
import type { Db, Doc } from '../db';
import { defineModel } from '../model';
import { mealMissionGoal, mealMissionPoints } from './meal-mission';
import { savedScanMealDates } from '../nutrition/saved-scan-meals';
import { type DayData, type QuestProfile, questHistory, weekStart, weeklyChallenges } from './quests';
import { fitnessTier } from '../coach/body-index';
import { advanceChain, type ChainState } from './quest-chain';
import { activityDate, calendarWeekday, earnsWorkoutCredit, workoutCreditFilter } from '../workouts/contract';
import { personalRecordDays, trainingToday } from '../workouts/personal-records';
import { scheduledWeekdays } from '../coach/coach-planner';
import { workoutSummary } from '../routes/workouts';
import { leaderboardService, leaderboardWeek, type Board, type LeaderboardPeriod } from '../leaderboard/service';
import { emptyRankerState, shiftWeek, type RankerState } from '../leaderboard/ranker-quest';

// --- verbatim: activity.service.ts
const missionRules = [
  { key: 'workout', title: 'Log 1 Working Set', target: 1, points: 100 },
  { key: 'meals', title: 'Log 3 Meals', target: 3, points: 60 },
  { key: 'water', title: 'Drink 8 Glasses of Water', target: 8, points: 40 },
  // A bonus: not needed for "all missions done", since nobody can set a best every day.
  { key: 'personal-record', title: 'Bonus: beat a previous best', target: 1, points: 75, bonus: true },
] as const;
/** On a weekday the plan leaves free, the training mission becomes a recovery mission met by the water goal. */
const REST_DAY_TITLE = 'Rest day: recovery counts (drink 8 glasses)';
const zoneDate = (date: Date, timezone: string) => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};
// --- end

const Activity = defineModel({ defaults: { state: () => ({}) } }); // Activity schema: timestamps, state Mixed default {}
type Leaderboard = { ensureRankerWeek(): Promise<unknown>; get(userId: string, period: LeaderboardPeriod, capture?: boolean): Promise<Board> };

/** WorkoutsService.creditHistory's aggregation, verbatim (the timezone is already valid here). */
function creditPipeline(userId: ObjectId, timezone: string): Doc[] {
  return [
    { $match: { userId, status: 'completed', endedAt: { $type: 'date' }, ...workoutCreditFilter } },
    { $group: {
      _id: { $ifNull: ['$activityDate', { $dateToString: { date: '$endedAt', format: '%Y-%m-%d', timezone: { $ifNull: ['$timezone', timezone] } } }] },
      endedAt: { $max: '$endedAt' },
      earlyBird: { $max: { $and: [{ $gte: [{ $hour: { date: '$endedAt', timezone } }, 5] }, { $lt: [{ $hour: { date: '$endedAt', timezone } }, 9] }] } },
    } },
    { $project: { _id: 0, status: { $literal: 'completed' }, activityDate: '$_id', endedAt: 1, earlyBird: 1 } },
  ];
}

/**
 * ActivityService.get(userId, timezone): summary(includeLeaderboard=true, persistChain=true). `generation` is the
 * caller's lifecycle generation, for the fenced chain save. `sessions` (all of the caller's) and `summary` (same timezone):
 * what GET /home has already read.
 */
export async function activityState(db: Db, userId: string, requestedTimezone: string | undefined, generation: number, deps: { leaderboard?: Leaderboard; sessions?: Promise<Doc[]>; summary?: Promise<Doc> } = {}) {
  const leaderboard: Leaderboard = deps.leaderboard ?? leaderboardService(db);
  const owner = new ObjectId(userId);
  await leaderboard.ensureRankerWeek().catch(() => undefined);
  const record = await db.collection('activity').findOne({ userId: owner });
  const state = (record?.state ?? {}) as { timezone?: string; questChain?: ChainState; rankerQuest?: RankerState };
  const timezone = resolveTimezone(requestedTimezone ?? state.timezone);
  const workouts = db.collection('workout_sessions');
  // One read serves the personal records, today's training and the training log.
  const sessions = deps.sessions ?? workouts.find({ userId: owner, status: { $in: ['active', 'completed'] } }, { projection: { userId: 1, status: 1, origin: 1, routineName: 1, startedAt: 1, endedAt: 1, timezone: 1, dayIndex: 1, scheduledDate: 1, activityDate: 1, 'exercises.exerciseId': 1, 'exercises.name': 1, sets: 1 } });
  const [nutrition, credit, rows, ranking, user, liftSummary, profile] = await Promise.all([
    // NutritionService.read(userId, projection): a lean findOne, or { meals: [], water: [] } when there is none.
    db.collection('nutrition').findOne({ userId: owner }, { projection: { userId: 1, 'meals.id': 1, 'meals.date': 1, 'meals.scanSavedAt': 1, 'meals.scanGroupId': 1, 'meals.protein': 1, 'meals.carbs': 1, 'meals.fat': 1, 'scanSaveReceipts.key': 1, 'scanSaveReceipts.mealIds': 1, 'water.date': 1, 'water.glasses': 1 } })
      .then(doc => (doc ?? { meals: [], water: [] }) as { meals: { id?: string; date: string; scanSavedAt?: Date; scanGroupId?: string; protein?: number | null; carbs?: number | null; fat?: number | null }[]; water: { date: string; glasses: number }[]; scanSaveReceipts?: { key: string; mealIds: string[] }[] }),
    workouts.aggregate(creditPipeline(owner, timezone)),
    sessions,
    leaderboard.get(userId, 'all').catch(() => null),
    db.collection('users').findOne({ _id: owner }, { projection: { createdAt: 1 } }),
    (deps.summary ?? workoutSummary(db, owner, timezone)).catch(() => null),
    db.collection('profiles').findOne({ userId: owner }, { projection: { userId: 1, days: 1, height: 1, heightInches: 1, heightUnit: 1, weight: 1, weightUnit: 1, activity: 1 } }).catch(() => null) as Promise<QuestProfile | null>,
  ]);
  const records = [...(personalRecordDays(rows as never, timezone).get(userId) ?? [])];
  const today = zoneDate(new Date(), timezone);

  const mealDates = nutrition.meals.map(meal => meal.date).filter((date): date is string => typeof date === 'string');
  const savedMealDates = savedScanMealDates(nutrition.meals, 'scanSaveReceipts' in nutrition ? nutrition.scanSaveReceipts : undefined);
  const waterByDate = new Map(nutrition.water.map(entry => [entry.date, entry.glasses]));
  const completedWorkouts = (credit as { status: string; endedAt?: Date; activityDate?: string; earlyBird?: boolean }[]).filter(workout => earnsWorkoutCredit(workout as never) && workout.endedAt);

  const todayStats = computeTodayStats(savedMealDates, completedWorkouts, waterByDate, today, timezone);
  const allMeals = buildMealCountMap(savedMealDates);
  const mealGoal = mealMissionGoal(today, allMeals);
  const allWorkoutDates = new Set(completedWorkouts.map(workout => workout.activityDate || activityDate(workout.endedAt!, timezone)));
  const planned = profile?.days?.length ? scheduledWeekdays(profile.days) : new Set<number>();
  const restDay = (date: string) => planned.size > 0 && !planned.has(calendarWeekday(date));
  // WorkoutsService.trainingToday.
  let training: ReturnType<typeof trainingToday> | null = null;
  try { training = trainingToday(rows as never, timezone, today); } catch { /* a session without a start time: today's counts stand in */ }
  const dailyMissions = buildDailyMissions({ meals: todayStats.meals, water: todayStats.water, sets: training?.workingSets ?? todayStats.workouts, beatBest: training?.beatBest ?? records.includes(today), restDay: restDay(today) }, mealGoal);
  const activityDates = buildActivityDates(mealDates, nutrition.water, allWorkoutDates);

  const dayData: DayData = { workouts: allWorkoutDates, records: new Set(records), active: activityDates, water: waterByDate,
    mealsDone: date => (allMeals.get(date) ?? 0) >= mealMissionGoal(date, allMeals) };
  const thisWeek = weekStart(today);
  // WorkoutsService.trainingLog.
  const log = rows.filter(row => row.status === 'completed' && row.endedAt instanceof Date && row.origin !== 'recorded-set');
  const storedChain = state.questChain;
  const chain = advanceChain(storedChain, log as never, new Date().toISOString());
  if (chain.changed) await saveChain(db, userId, generation, storedChain?.version, chain.state, !record).catch(() => undefined);

  const quests = questHistory(profile, dayData, today);
  const dayStreak = computeStreak(activityDates, today);
  const currentExp = computeExp(allMeals, allWorkoutDates, waterByDate) + records.length * 150 + quests.exp + chain.state.xp;
  const earnedPoints = dailyMissions.filter(m => m.complete).reduce((sum, m) => sum + m.points, 0);
  const goalDays = new Set([...new Set([...allMeals.keys(), ...waterByDate.keys()])].filter(date => (allWorkoutDates.has(date) || restDay(date)) && (allMeals.get(date) ?? 0) >= mealMissionGoal(date, allMeals) && (waterByDate.get(date) ?? 0) >= 8));
  const level = Math.floor(currentExp / 100) + 1;
  const maxLift = liftSummary ? (liftSummary.personalRecords as { loadKg?: number }[]).reduce((max: number, record: { loadKg?: number }) => Number.isFinite(record.loadKg) ? Math.max(max, record.loadKg!) : max, 0) : null;
  const ranker = { ...emptyRankerState(), ...state.rankerQuest };
  const badges = buildBadges(completedWorkouts, nutrition.meals, waterByDate, activityDates, records, ranking?.self.points ? ranking.self.rank : null, ranking !== null, { level, goalDays, maxLift, ranker });
  const rankerQuest = await rankerView(leaderboard, userId, ranker);

  return {
    state: {
      timezone,
      questProgress: {
        workout: Math.min(training?.workingSets ?? todayStats.workouts, 1),
        meals: Math.min(todayStats.meals, mealGoal),
        water: Math.min(todayStats.water, 8),
      },
      level: Math.floor(currentExp / 100) + 1,
      currentExp: currentExp % 100,
      nextLevelExp: 100,
      dayStreak,
      activityDates: [...activityDates].sort(),
      accountCreatedAt: user?.createdAt ?? null,
      earnedPoints,
      questWeeks: { plan: quests.planWeeks, challenges: quests.challengeWeeks },
      personalQuestsCompleted: chain.state.completed,
    },
    dailyMissions,
    personalQuests: chain.view,
    personalQuestLog: chain.state.recent,
    weeklyChallenges: weeklyChallenges(dayData, thisWeek, today, fitnessTier(profile)),
    badges,
    rankerQuest,
  };
}

/** Model.updateOne compare-and-set on the chain version (upsert only for a new user), fenced; Mongoose adds the timestamps. */
async function saveChain(db: Db, userId: string, generation: number, version: number | undefined, chain: ChainState, insert: boolean) {
  const id = new ObjectId(userId);
  const update = { $set: { 'state.questChain': chain }, $setOnInsert: { userId: id } };
  return db.fenced(userId, generation, [{ op: 'findOneAndUpdate', coll: 'activity',
    filter: { userId: id, ...(version === undefined ? { 'state.questChain': { $exists: false } } : { 'state.questChain.version': version }) },
    ...(insert ? { upsert: true as const, update: Activity.upsert(update, 'updateOne') } : { update: Activity.update(update) }) }]);
}

/** ActivityService.rankerView. */
async function rankerView(leaderboard: Leaderboard, userId: string, ranker: RankerState) {
  const week = leaderboardWeek(), current = ranker.current?.week === week ? ranker.current : undefined;
  const penalty = ranker.penalty?.week === week ? ranker.penalty : null, last = ranker.results[0] ?? null;
  if (!current && !penalty && !(last && last.week === shiftWeek(week, -1))) return null;
  let live = null;
  if (current) {
    const board = await leaderboard.get(userId, 'week', false).catch(() => null);
    if (board) {
      const rival = board.entries.find(entry => entry.userId === current.rivalId);
      const onTrack = current.tier === 'hold-throne' ? board.self.rank === 1 && board.self.points > current.startPoints : board.self.rank <= current.targetRank;
      live = { rank: board.self.rank, points: board.self.points, onTrack, ...(rival ? { rivalName: rival.name, rivalRank: rival.rank, rivalPoints: rival.points } : {}) };
    }
  }
  const { rivalId: _rivalId, ...quest } = current ?? {};
  return { current: current ? quest : null, live, last, penalty, completions: ranker.completions, streak: ranker.streak, endsAt: `${shiftWeek(week, 1)}T00:00:00.000Z` };
}

// --- verbatim: activity.service.ts
function resolveTimezone(requested?: unknown): string {
  let timezone = typeof requested === 'string' ? requested : 'UTC';
  try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); }
  catch { timezone = 'UTC'; }
  return timezone;
}

function computeTodayStats(savedMealDates: string[], completedWorkouts: any[], waterByDate: Map<string, number>, today: string, timezone: string) {
  return {
    meals: savedMealDates.filter(date => date === today).length,
    water: waterByDate.get(today) ?? 0,
    workouts: completedWorkouts.filter(w => (w.activityDate || activityDate(w.endedAt!, w.timezone ?? timezone)) === today).length,
  };
}

export function buildDailyMissions(today: { meals: number; water: number; sets: number; beatBest: boolean; restDay: boolean }, mealGoal: number) {
  return missionRules.map(rule => {
    // Training on a rest day still counts as training; otherwise the rest day is met by the water goal.
    // No points: the leaderboard and XP only credit training, so the card must not promise any.
    if (rule.key === 'workout' && today.restDay && today.sets < 1) return { ...rule, title: REST_DAY_TITLE, target: 8, points: 0, progress: Math.min(today.water, 8), complete: today.water >= 8, restDay: true };
    const progress = rule.key === 'workout' ? today.sets :
                     rule.key === 'meals' ? today.meals :
                     rule.key === 'water' ? today.water : Number(today.beatBest);
    if (rule.key === 'meals' && mealGoal === 2) return { ...rule, title: 'Build on yesterday: log 2 meals', target: 2, points: progress >= 3 ? 60 : 40, progress: Math.min(progress, 2), complete: progress >= 2 };
    return { ...rule, progress: Math.min(progress, rule.target), complete: progress >= rule.target };
  });
}

function buildMealCountMap(mealDates: string[]): Map<string, number> {
  const allMeals = new Map<string, number>();
  for (const date of mealDates) allMeals.set(date, (allMeals.get(date) ?? 0) + 1);
  return allMeals;
}

function buildActivityDates(mealDates: string[], waterEntries: any[], allWorkoutDates: Set<string>): Set<string> {
  return new Set([
    ...mealDates,
    ...waterEntries.filter((entry: any) => entry.glasses > 0).map((entry: any) => entry.date),
    ...allWorkoutDates,
  ]);
}

function computeStreak(activityDates: Set<string>, today: string): number {
  const previousDay = (date: string) => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
  };
  let dayStreak = 0;
  // Today still counts as in progress, so a streak only breaks once a whole day passes with no activity.
  let cursorDay = activityDates.has(today) ? today : previousDay(today);
  for (let days = 0; days < 365; days++) {
    if (!activityDates.has(cursorDay)) break;
    dayStreak++;
    cursorDay = previousDay(cursorDay);
  }
  return dayStreak;
}

function computeExp(allMeals: Map<string, number>, allWorkouts: Set<string>, allWater: Map<string, number>): number {
  let currentExp = 0;
  const historicalDates = new Set([...allMeals.keys(), ...allWorkouts, ...allWater.keys()]);
  for (const date of historicalDates) {
    if (allWorkouts.has(date)) currentExp += 100;
    const target = mealMissionGoal(date, allMeals);
    currentExp += mealMissionPoints(allMeals.get(date) ?? 0, target);
    if ((allWater.get(date) ?? 0) >= 8) currentExp += 40;
  }
  return currentExp;
}

function buildBadges(completedWorkouts: any[], meals: { date: string; protein?: number | null; carbs?: number | null; fat?: number | null }[], allWater: Map<string, number>, activityDates: Set<string>, records: string[], rank: number | null, rankingAvailable: boolean, extras: { level: number; goalDays: Set<string>; maxLift: number | null; ranker: RankerState }) {
  const longest = [...activityDates].sort().reduce((state, date) => { const previous = state.previous && new Date(`${state.previous}T00:00:00Z`); const consecutive = previous && new Date(`${date}T00:00:00Z`).getTime() - previous.getTime() === 86400000; const count = consecutive ? state.count + 1 : 1; return { previous: date, count, longest: Math.max(state.longest, count) }; }, { previous: '', count: 0, longest: 0 }).longest;
  const macros = new Map<string, { protein: number; carbs: number; fat: number; complete: boolean }>();
  for (const meal of meals) {
    if (!meal.date) continue;
    const total = macros.get(meal.date) ?? { protein: 0, carbs: 0, fat: 0, complete: true };
    for (const key of ['protein', 'carbs', 'fat'] as const) {
      const value = meal[key];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) total.complete = false;
      else total[key] += value;
    }
    macros.set(meal.date, total);
  }
  const early = completedWorkouts.some(workout => workout.earlyBird === true);
  const maxWater = [...allWater.values()].reduce((max, glasses) => Math.max(max, glasses), 0);
  const completeMacroDays = [...macros.values()].filter(day => day.complete);
  const macroProgress = completeMacroDays.length ? Math.round(completeMacroDays.reduce((max, day) => Math.max(max, Math.min(day.protein / 140, day.carbs / 240, day.fat / 70, 1)), 0) * 100) : meals.length ? null : 0;
  const longestGoal = [...extras.goalDays].sort().reduce((state, date) => { const next = state.previous && new Date(`${date}T00:00:00Z`).getTime() - new Date(`${state.previous}T00:00:00Z`).getTime() === 86400000; const count = next ? state.count + 1 : 1; return { previous: date, count, longest: Math.max(state.longest, count) }; }, { previous: '', count: 0, longest: 0 }).longest;
  const waterGoalDays = [...allWater.values()].filter(glasses => glasses >= 8).length;
  const levelBadge = (id: string, title: string, target: number) => ({ id, title, icon: 'medal', earned: extras.level >= target, description: `Reach level ${target}.`, progress: { current: extras.level, target, unit: 'levels' } });
  const rankBadge = (id: string, title: string, target: number) => ({ id, title, icon: 'crown', earned: rank !== null && rank <= target, available: rankingAvailable, description: rankingAvailable ? `Reach the top ${target} in all-time quest points.` : 'Leaderboard is unavailable right now.', ...(rankingAvailable ? { progressText: rank === null ? 'Earn quest points to enter the rankings.' : `Current all-time rank: #${rank}` } : {}) });
  const liftBadge = (target: number) => ({ id: `lift-${target}`, title: `${target}kg Dominator`, icon: 'dumbbell', earned: extras.maxLift !== null && extras.maxLift >= target, available: extras.maxLift !== null, description: extras.maxLift === null ? 'Saved lift data is unavailable.' : `Complete a logged set with at least ${target} kg. Self-reported loads.`, ...(extras.maxLift !== null ? { progress: { current: extras.maxLift, target, unit: 'kg lifted' } } : {}) });
  const calorieBadge = (target: number) => ({ id: `calories-${target}`, title: `${target.toLocaleString('en-US')} calories burned`, icon: 'fire', earned: false, available: false, description: 'Total calories burned are not tracked yet.' });
  return [
    { id: 'streak-3', title: 'Finding your rhythm', icon: 'fire', earned: longest >= 3, description: 'Record activity on three consecutive days.', progress: { current: Math.min(longest, 3), target: 3, unit: 'days' } },
    { id: 'streak-10', title: '10-day streak', icon: 'fire', earned: longest >= 10, description: 'Record activity on 10 consecutive days.', progress: { current: longest, target: 10, unit: 'days' } },
    { id: 'first-pr', title: 'First PR', icon: 'trophy', earned: records.length > 0, description: 'Record your first personal best.', progress: { current: Math.min(records.length, 1), target: 1, unit: 'personal record' } },
    { id: 'perfect-form', title: 'Perfect form', icon: 'medal', earned: false, available: false, description: 'Form scoring is not available yet.' },
    { id: 'hydrated', title: 'Hydrated', icon: 'water', earned: maxWater >= 8, description: 'Log 8 glasses of water in one day.', progress: { current: maxWater, target: 8, unit: 'glasses in one day' } },
    { id: 'macro-master', title: 'Macro master', icon: 'target', earned: [...macros.values()].some(day => day.complete && day.protein >= 140 && day.carbs >= 240 && day.fat >= 70), description: 'Reach 140g protein, 240g carbs and 70g fat in one day.', ...(macroProgress !== null ? { progress: { current: macroProgress, target: 100, unit: '% of closest complete day' } } : {}) },
    { id: 'streak-30', title: '30-day streak', icon: 'fire', earned: longest >= 30, description: 'Record activity on 30 consecutive days.', progress: { current: longest, target: 30, unit: 'days' } },
    { id: 'top-10', title: 'Top 10', icon: 'crown', earned: rank !== null && rank <= 10, available: rankingAvailable, description: rankingAvailable ? 'Reach the top 10 in all-time quest points.' : 'Leaderboard is unavailable right now.', ...(rankingAvailable ? { progressText: rank === null ? 'Earn quest points to enter the rankings.' : `Current all-time rank: #${rank}` } : {}) },
    { id: 'early-bird', title: 'Early bird', icon: 'sun', earned: early, description: 'Complete a workout between 5:00 and 9:00 AM in your activity timezone.', progress: { current: Number(early), target: 1, unit: 'early workout' } },
    { id: 'personal-record', title: 'New Personal Record', icon: 'trophy', earned: records.length > 0, description: 'Record a personal best.', progress: { current: Math.min(records.length, 1), target: 1, unit: 'personal record' } },
    { id: 'goal-7', title: '7-day Goal Completed', icon: 'target', earned: longestGoal >= 7, description: 'Complete all daily missions on 7 consecutive days.', progress: { current: longestGoal, target: 7, unit: 'consecutive days' } },
    rankBadge('top-100', 'Top 100 Overall Participant', 100), rankBadge('top-50', 'Top 50 Overall Participant', 50), rankBadge('top-1', 'Number 1 Overall', 1),
    { id: 'best-form', title: 'Best Form', icon: 'medal', earned: false, available: false, description: 'Verified form scoring is not available yet.' },
    levelBadge('level-beginner', 'Beginner', 1), levelBadge('level-amateur', 'Amateur', 5), levelBadge('level-pro', 'Pro', 15), levelBadge('level-veteran', 'Veteran', 30),
    calorieBadge(100), calorieBadge(1000), calorieBadge(10000), calorieBadge(100000),
    liftBadge(50), liftBadge(150),
    { id: 'hydration-20', title: 'Reach 20 Hydration Goals', icon: 'water', earned: waterGoalDays >= 20, description: 'Reach the 8-glass hydration goal on 20 separate days.', progress: { current: waterGoalDays, target: 20, unit: 'days' } },
    { id: 'streak-100', title: '100-day streak', icon: 'fire', earned: longest >= 100, description: 'Record activity on 100 consecutive days.', progress: { current: longest, target: 100, unit: 'days' } },
    { id: 'first-workout', title: 'Workout Completed', icon: 'dumbbell', earned: completedWorkouts.length > 0, description: 'Complete your first workout.', progress: { current: Number(completedWorkouts.length > 0), target: 1, unit: 'workout' } },
    ...([['ranker-1', 'Contender', 1], ['ranker-3', 'Challenger', 3], ['ranker-7', 'Rival', 7], ['ranker-14', 'Warlord', 14], ['ranker-30', 'Sovereign', 30], ['ranker-52', 'Eternal Ranker', 52]] as const).map(([id, title, target]) =>
      ({ id, title, icon: 'crown', earned: extras.ranker.completions >= target, description: `Complete ${target === 1 ? 'a ranker quest' : `${target} ranker quests`}. Finish a week near the top of the weekly leaderboard to get one.`, progress: { current: Math.min(extras.ranker.completions, target), target, unit: target === 1 ? 'ranker quest' : 'ranker quests' } })),
    { id: 'ranker-streak-4', title: 'Unbroken Crown', icon: 'crown', earned: extras.ranker.bestStreak >= 4, description: 'Complete 4 ranker quests in a row.', progress: { current: Math.min(extras.ranker.bestStreak, 4), target: 4, unit: 'in a row' } },
  ];
}
// --- end
