import { mealMissionGoal, mealMissionPoints } from './meal-mission.js';
import { savedScanMealDates } from '../nutrition/saved-scan-meals.js';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { Profile } from '../profile/schemas/profile.schema.js';
import { type DayData, type QuestProfile, questHistory, weekStart, weeklyChallenges } from './quests.js';
import { fitnessTier } from '../profile/body-index.js';
import { advanceChain, type ChainState } from './quest-chain.js';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { NutritionService } from '../nutrition/nutrition.service.js';
import { WorkoutsService } from '../workouts/workouts.service.js';
import { UpdateActivityDto } from './dto/activity.dto.js';
import { Activity } from './schemas/activity.schema.js';
import { activityDate, calendarWeekday, earnsWorkoutCredit } from '../workouts/workout-contract.js';
import { scheduledWeekdays } from '../coach/coach-planner.js';
import { LeaderboardService, leaderboardWeek } from '../leaderboard/leaderboard.service.js';
import { emptyRankerState, shiftWeek, type RankerState } from '../leaderboard/ranker-quest.js';
import { User } from '../auth/schemas/user.schema.js';
import { AccountLifecycleFence } from '../privacy/account-lifecycle-fence.js';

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

@Injectable()
export class ActivityService {
  constructor(
    @InjectModel(Activity.name) private readonly model: Model<Activity>,
    private readonly nutrition: NutritionService,
    private readonly workouts: WorkoutsService,
    private readonly leaderboard: LeaderboardService,
    @InjectModel(User.name) private readonly users: Model<User>,
    // Optional so missions still load where the profile model is not wired (unit tests, chat context).
    @Optional() @InjectModel(Profile.name) private readonly profiles?: Model<Profile>,
  ) {}

  /** Saves the quest chain only if no other request advanced it first (compare-and-set on its version). */
  private async saveChain(userId: string, version: number | undefined, chain: ChainState, insert: boolean) {
    const id = new Types.ObjectId(userId);
    return new AccountLifecycleFence(this.model.db).withActiveWrite(userId, async session => this.model.updateOne(
      { userId: id, ...(version === undefined ? { 'state.questChain': { $exists: false } } : { 'state.questChain.version': version }) },
      { $set: { 'state.questChain': chain }, $setOnInsert: { userId: id } },
      { upsert: insert, session },
    ));
  }

  private async userState(userId: string) {
    return new AccountLifecycleFence(this.model.db).withActiveWrite(userId, async session => this.model.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $setOnInsert: { userId: new Types.ObjectId(userId), state: { timezone: 'UTC' } } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session },
    ));
  }

  async get(userId: string, requestedTimezone?: string) {
    return this.summary(userId, requestedTimezone, true);
  }

  /** Own records only, with no leaderboard reads or snapshot writes. */
  async getForAssistant(userId: string, timezone?: string) {
    return this.summary(userId, timezone, false);
  }

  /** Administrator view: compute the same badges without changing the user's quest chain. */
  async getForAdmin(userId: string) {
    return this.summary(userId, undefined, true, false);
  }

  private async summary(userId: string, requestedTimezone: string | undefined, includeLeaderboard: boolean, persistChain = includeLeaderboard) {
    // The weekly ranker pass writes for everyone, so only the user's own app read may start it (never assistant or admin reads).
    if (includeLeaderboard && persistChain && typeof this.leaderboard.ensureRankerWeek === 'function') await this.leaderboard.ensureRankerWeek().catch(() => undefined);
    const record = await this.model.findOne({ userId: new Types.ObjectId(userId) }).exec();
    const timezone = resolveTimezone(requestedTimezone ?? record?.state?.timezone);
    const [nutrition, workouts, records, ranking, user, liftSummary] = await Promise.all([this.nutrition.read(userId, 'userId meals.id meals.date meals.scanSavedAt meals.scanGroupId meals.protein meals.carbs meals.fat scanSaveReceipts.key scanSaveReceipts.mealIds water.date water.glasses'), this.workouts.creditHistory(userId, timezone), this.workouts.personalRecordDays(userId, timezone), includeLeaderboard ? (persistChain ? this.leaderboard.get(userId, 'all') : this.leaderboard.get(userId, 'all', false)).catch(() => null) : Promise.resolve(null), this.users.findById(userId).select('createdAt').lean().exec(), typeof this.workouts.summary === 'function' ? this.workouts.summary(userId, timezone).catch(() => null) : Promise.resolve(null)]);
    const today = zoneDate(new Date(), timezone);

    const mealDates = nutrition.meals.map(meal => meal.date).filter((date): date is string => typeof date === 'string');
    const savedMealDates = savedScanMealDates(nutrition.meals, 'scanSaveReceipts' in nutrition ? nutrition.scanSaveReceipts : undefined);
    const waterByDate = new Map(nutrition.water.map(entry => [entry.date, entry.glasses]));
    const completedWorkouts = workouts.filter(workout => earnsWorkoutCredit(workout) && workout.endedAt);

    const todayStats = computeTodayStats(savedMealDates, completedWorkouts, waterByDate, today, timezone);


    const allMeals = buildMealCountMap(savedMealDates);
    const mealGoal = mealMissionGoal(today, allMeals);
    const allWorkoutDates = new Set(completedWorkouts.map(workout => workout.activityDate || activityDate(workout.endedAt!, timezone)));
    // Training days feed the Oathkeeper badge, rest-day missions and goal days; body fields set the quest tier. A missing profile means no plan weeks and the default tier.
    const profile = this.profiles ? await this.profiles.findOne({ userId: new Types.ObjectId(userId) }).select('userId days height heightInches heightUnit weight weightUnit activity').lean().exec().catch(() => null) as QuestProfile | null : null;
    const planned = profile?.days?.length ? scheduledWeekdays(profile.days) : new Set<number>();
    const restDay = (date: string) => planned.size > 0 && !planned.has(calendarWeekday(date));
    // Older service doubles and a failed read fall back to finished workouts and load records, which is what missions used before.
    const training = typeof this.workouts.trainingToday === 'function' ? await this.workouts.trainingToday(userId, timezone, today).catch(() => null) : null;
    const dailyMissions = buildDailyMissions({ meals: todayStats.meals, water: todayStats.water, sets: training?.workingSets ?? todayStats.workouts, beatBest: training?.beatBest ?? records.includes(today), restDay: restDay(today) }, mealGoal);
    const activityDates = buildActivityDates(mealDates, nutrition.water, allWorkoutDates);

    const dayData: DayData = { workouts: allWorkoutDates, records: new Set(records), active: activityDates, water: waterByDate,
      mealsDone: date => (allMeals.get(date) ?? 0) >= mealMissionGoal(date, allMeals) };
    const thisWeek = weekStart(today);
    // Personal quests: a chain built from the training log. A finished quest is saved and replaced by a harder one;
    // the assistant path only reads, so it never writes.
    const log = typeof this.workouts.trainingLog === 'function' ? await this.workouts.trainingLog(userId).catch(() => []) : [];
    const storedChain = record?.state?.questChain as ChainState | undefined;
    const chain = advanceChain(storedChain, log, new Date().toISOString());
    if (chain.changed && persistChain) await this.saveChain(userId, storedChain?.version, chain.state, !record).catch(() => undefined);

    const quests = questHistory(profile, dayData, today);
    const dayStreak = computeStreak(activityDates, today);
    const currentExp = computeExp(allMeals, allWorkoutDates, waterByDate) + records.length * 150 + quests.exp + chain.state.xp;
    const earnedPoints = dailyMissions.filter(m => m.complete).reduce((sum, m) => sum + m.points, 0);
    // A goal day completes every required mission: training (or a planned rest day), meals and water. The PR bonus is not required.
    const goalDays = new Set([...new Set([...allMeals.keys(), ...waterByDate.keys()])].filter(date => (allWorkoutDates.has(date) || restDay(date)) && (allMeals.get(date) ?? 0) >= mealMissionGoal(date, allMeals) && (waterByDate.get(date) ?? 0) >= 8));
    const level = Math.floor(currentExp / 100) + 1;
    const maxLift = liftSummary ? liftSummary.personalRecords.reduce((max: number, record: { loadKg?: number }) => Number.isFinite(record.loadKg) ? Math.max(max, record.loadKg!) : max, 0) : null;
    const ranker = { ...emptyRankerState(), ...(record?.state?.rankerQuest as RankerState | undefined) };
    const badges = buildBadges(completedWorkouts, nutrition.meals, waterByDate, activityDates, records, ranking?.self.points ? ranking.self.rank : null, ranking !== null, { level, goalDays, maxLift, ranker });
    const rankerQuest = includeLeaderboard ? await this.rankerView(userId, ranker) : null;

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

  /** This week's ranker quest with live standing, last week's result and any penalty now in force; null when there is nothing to show. */
  private async rankerView(userId: string, ranker: RankerState) {
    const week = leaderboardWeek(), current = ranker.current?.week === week ? ranker.current : undefined;
    const penalty = ranker.penalty?.week === week ? ranker.penalty : null, last = ranker.results[0] ?? null;
    if (!current && !penalty && !(last && last.week === shiftWeek(week, -1))) return null;
    let live = null;
    if (current) {
      // Read-only: no snapshot capture from this extra read.
      const board = await this.leaderboard.get(userId, 'week', false).catch(() => null);
      if (board) {
        const rival = board.entries.find(entry => entry.userId === current.rivalId);
        const onTrack = current.tier === 'hold-throne' ? board.self.rank === 1 && board.self.points > current.startPoints : board.self.rank <= current.targetRank;
        live = { rank: board.self.rank, points: board.self.points, onTrack, ...(rival ? { rivalName: rival.name, rivalRank: rival.rank, rivalPoints: rival.points } : {}) };
      }
    }
    const { rivalId: _rivalId, ...quest } = current ?? {};
    return { current: current ? quest : null, live, last, penalty, completions: ranker.completions, streak: ranker.streak, endsAt: `${shiftWeek(week, 1)}T00:00:00.000Z` };
  }

  // update() is intentionally kept separate — it validates and persists, then delegates to get().
  async update(userId: string, dto: UpdateActivityDto) {
    const timezone = dto.state.timezone;
    if (timezone) {
      try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); }
      catch { throw new BadRequestException('Timezone is not supported'); }
    }
    // Atomic dotted $set: rewriting the whole Mixed `state` would erase questChain, rankerQuest and other keys.
    const id = new Types.ObjectId(userId);
    if (timezone) await new AccountLifecycleFence(this.model.db).withActiveWrite(userId, async session => this.model.updateOne(
      { userId: id },
      { $set: { 'state.timezone': timezone }, $setOnInsert: { userId: id } },
      { upsert: true, session },
    ));
    else await this.userState(userId);
    return this.get(userId);
  }
}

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
