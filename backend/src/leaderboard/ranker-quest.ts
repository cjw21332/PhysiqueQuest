/**
 * Ranker quests: last week's top finishers get one personal weekly challenge sized to their rank.
 * Losing costs a share of next week's weekly points (never all-time points, XP or level) and resets the streak.
 * Everything here is pure; LeaderboardService runs it once per week for every qualifier.
 */
export type RankerTier = 'hold-throne' | 'take-throne' | 'podium' | 'climb';
export type TableRow = { userId: string; name: string; points: number; rank: number };
export type RankerQuest = { week: string; tier: RankerTier; startRank: number; startPoints: number; targetRank: number; /** Account id only: the name is looked up live, so a renamed, hidden or deleted rival is never shown. */ rivalId?: string };
export type RankerResult = { week: string; tier: RankerTier; outcome: 'won' | 'lost' | 'void'; finalRank?: number; penalty?: number };
export type RankerState = { processedWeek?: string; current?: RankerQuest; results: RankerResult[]; completions: number; streak: number; bestStreak: number; penalty?: { week: string; points: number } };

export const MAX_QUALIFIERS = 10;
/** Below this many scorers in a week nobody qualifies, so a near-empty board never hands out penalty quests. */
export const MIN_SCORERS = 3;
export const PENALTY_RATE = 0.15;
export const PENALTY_CAP = 250;
const KEEP_RESULTS = 12;

export const emptyRankerState = (): RankerState => ({ results: [], completions: 0, streak: 0, bestStreak: 0 });
export const shiftWeek = (week: string, weeks: number) => { const date = new Date(`${week}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + weeks * 7); return date.toISOString().slice(0, 10); };

/** How many top finishers qualify: the top half of last week's scorers, at most ten. */
export const qualifierCount = (scorers: number) => scorers < MIN_SCORERS ? 0 : Math.min(MAX_QUALIFIERS, Math.floor(scorers / 2));

/**
 * One quest per qualifier. Targets use the rank numbers everyone sees on the board; the named rival is always a
 * visible user, so hidden accounts are never shown to anyone.
 */
export function assignRankerQuests(table: TableRow[], hidden: Set<string>, week: string): Map<string, RankerQuest> {
  const quests = new Map<string, RankerQuest>();
  const count = qualifierCount(table.filter(row => row.points > 0).length);
  const visible = table.filter(row => !hidden.has(row.userId)).sort((a, b) => a.rank - b.rank);
  // The visible user at the target rank, or the nearest visible one above it.
  const rivalAt = (rank: number, self: string) => [...visible].reverse().find(row => row.rank <= rank && row.userId !== self);
  for (const row of visible) {
    if (row.rank > count || row.points <= 0) continue;
    const tier: RankerTier = row.rank === 1 ? 'hold-throne' : row.rank <= 3 ? 'take-throne' : row.rank <= 5 ? 'podium' : 'climb';
    const targetRank = tier === 'hold-throne' ? 1 : tier === 'take-throne' ? row.rank - 1 : tier === 'podium' ? 3 : row.rank - 2;
    const rival = tier === 'hold-throne' ? visible.find(other => other.rank > 1) : rivalAt(targetRank, row.userId);
    quests.set(row.userId, { week, tier, startRank: row.rank, startPoints: row.points, targetRank, ...(rival ? { rivalId: rival.userId } : {}) });
  }
  return quests;
}

/** Judges a finished week. A user missing from the final table (deleted or hidden) is void: no win, no penalty. */
export function judgeRankerQuest(quest: RankerQuest, table: TableRow[], hidden: Set<string>, userId: string): RankerResult {
  const row = table.find(item => item.userId === userId);
  if (!row || hidden.has(userId)) return { week: quest.week, tier: quest.tier, outcome: 'void' };
  const won = quest.tier === 'hold-throne' ? row.rank === 1 && row.points > quest.startPoints : row.rank <= quest.targetRank;
  return won ? { week: quest.week, tier: quest.tier, outcome: 'won', finalRank: row.rank }
    : { week: quest.week, tier: quest.tier, outcome: 'lost', finalRank: row.rank, penalty: Math.min(PENALTY_CAP, Math.round(row.points * PENALTY_RATE)) };
}

/**
 * Moves one user's state into `week`: judges last week's quest against its final table, sets any penalty for this
 * week, and stores this week's quest. Running it twice for the same week changes nothing.
 */
export function advanceRankerState(stored: RankerState | undefined, week: string, finished: TableRow[], hidden: Set<string>, userId: string, quest: RankerQuest | undefined): RankerState {
  const state = { ...emptyRankerState(), ...stored };
  if (state.processedWeek && state.processedWeek >= week) return state;
  let result: RankerResult | undefined;
  // Only last week's table is at hand; an older unjudged quest (a missed pass) is voided rather than guessed.
  if (state.current && state.current.week < week) result = state.current.week === shiftWeek(week, -1) ? judgeRankerQuest(state.current, finished, hidden, userId) : { week: state.current.week, tier: state.current.tier, outcome: 'void' };
  const won = result?.outcome === 'won', lost = result?.outcome === 'lost';
  const streak = won ? state.streak + 1 : lost ? 0 : state.streak;
  return {
    processedWeek: week,
    ...(quest ? { current: quest } : {}),
    results: result ? [result, ...state.results].slice(0, KEEP_RESULTS) : state.results,
    completions: state.completions + Number(won),
    streak,
    bestStreak: Math.max(state.bestStreak, streak),
    ...(lost && result!.penalty ? { penalty: { week, points: result!.penalty } } : {}),
  };
}

/** Weekly points after ranker penalties, never below zero. */
export function applyPenalties(points: Map<string, number>, penalties: Map<string, number>) {
  const next = new Map(points);
  for (const [userId, penalty] of penalties) next.set(userId, Math.max(0, (next.get(userId) ?? 0) - penalty));
  return next;
}
