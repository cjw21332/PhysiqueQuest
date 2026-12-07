import { describe, expect, it } from 'vitest';
import { advanceRankerState, applyPenalties, assignRankerQuests, judgeRankerQuest, qualifierCount, type TableRow } from './ranker-quest.js';

const table = (points: number[]): TableRow[] => points.map((value, index) => ({ userId: `u${index + 1}`, name: `User ${index + 1}`, points: value, rank: index + 1 }));
const W1 = '2026-11-30', W2 = '2026-12-07', W3 = '2026-12-14';

describe('ranker quests', () => {
  it('qualifies the top half of scorers, at most ten, and nobody below three scorers', () => {
    expect([qualifierCount(2), qualifierCount(3), qualifierCount(7), qualifierCount(40)]).toEqual([0, 1, 3, 10]);
    expect(assignRankerQuests(table([500, 400, 0, 0, 0, 0]), new Set(), W2).size).toBe(0);
  });

  it('sizes each quest to the rank and names the nearest visible rival', () => {
    const quests = assignRankerQuests(table(Array.from({ length: 24 }, (_, index) => 2400 - index * 100)), new Set(['u2']), W2);
    expect(quests.size).toBe(9); // ten qualify; hidden #2 gets none
    expect(quests.get('u1')).toMatchObject({ tier: 'hold-throne', targetRank: 1, rivalId: 'u3' });
    expect(quests.get('u3')).toMatchObject({ tier: 'take-throne', targetRank: 2, rivalId: 'u1' }); // hidden #2 is never named
    expect(quests.get('u5')).toMatchObject({ tier: 'podium', targetRank: 3, rivalId: 'u3' });
    expect(quests.get('u8')).toMatchObject({ tier: 'climb', targetRank: 6, rivalId: 'u6' });
    expect(quests.has('u11')).toBe(false);
  });

  it('judges wins and losses per tier and caps the penalty', () => {
    const hold = { week: W2, tier: 'hold-throne' as const, startRank: 1, startPoints: 1000, targetRank: 1 };
    expect(judgeRankerQuest(hold, table([1100, 900, 800]), new Set(), 'u1').outcome).toBe('won');
    expect(judgeRankerQuest(hold, table([1000, 900, 800]), new Set(), 'u1')).toMatchObject({ outcome: 'lost', penalty: 150 });
    const climb = { week: W2, tier: 'climb' as const, startRank: 8, startPoints: 300, targetRank: 6 };
    const finals = table([5000, 4000, 3500, 3200, 3000, 2900, 2800, 2700]);
    expect(judgeRankerQuest(climb, finals, new Set(), 'u6').outcome).toBe('won');
    expect(judgeRankerQuest(climb, finals, new Set(), 'u7')).toMatchObject({ outcome: 'lost', finalRank: 7, penalty: 250 });
    expect(judgeRankerQuest(climb, finals, new Set(['u7']), 'u7').outcome).toBe('void');
    expect(judgeRankerQuest(climb, finals, new Set(), 'gone').outcome).toBe('void');
  });

  it('advances once per week, sets the penalty for the next week and tracks streaks', () => {
    const quest = { week: W2, tier: 'podium' as const, startRank: 4, startPoints: 500, targetRank: 3 };
    const won = advanceRankerState({ processedWeek: W2, current: quest, results: [], completions: 0, streak: 0, bestStreak: 0 }, W3, table([900, 800, 700, 600]), new Set(), 'u3', undefined);
    expect(won).toMatchObject({ processedWeek: W3, completions: 1, streak: 1, bestStreak: 1 });
    expect(won.current).toBeUndefined();
    expect(won.penalty).toBeUndefined();
    expect(advanceRankerState(won, W3, [], new Set(), 'u3', quest)).toEqual(won); // a second pass in the same week is a no-op

    const lost = advanceRankerState({ ...won, processedWeek: W2, current: quest }, W3, table([900, 800, 700, 600]), new Set(), 'u4', undefined);
    expect(lost).toMatchObject({ completions: 1, streak: 0, bestStreak: 1, penalty: { week: W3, points: 90 } });
  });

  it('voids a quest whose week was never judged', () => {
    const stale = { week: W1, tier: 'climb' as const, startRank: 7, startPoints: 100, targetRank: 5 };
    const next = advanceRankerState({ processedWeek: W1, current: stale, results: [], completions: 0, streak: 2, bestStreak: 2 }, W3, table([1, 1, 1]), new Set(), 'u1', undefined);
    expect(next.results[0].outcome).toBe('void');
    expect(next).toMatchObject({ streak: 2 });
    expect(next.penalty).toBeUndefined();
  });

  it('subtracts penalties without going below zero', () => {
    expect([...applyPenalties(new Map([['a', 100], ['b', 40]]), new Map([['a', 30], ['b', 90], ['c', 10]]))]).toEqual([['a', 70], ['b', 0], ['c', 0]]);
  });
});
