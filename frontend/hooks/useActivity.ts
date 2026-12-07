'use client';
import { api } from '../lib/api';
import { useAppResource } from './useAppResource';

export type DailyMission = { key: string; title: string; target: number; progress: number; points: number; complete: boolean; reason?: string; level?: number; /** Optional extra; not needed to finish the day. */ bonus?: boolean; restDay?: boolean };
export type QuestLogEntry = { title: string; points: number; completedAt: string; slot?: string; level?: number };
export type ActivityBadge = { id: string; title: string; icon: string; earned: boolean; available?: boolean; description?: string; progressText?: string; progress?: { current: number; target: number; unit: string } };
export type ActivityState = { timezone: string; questProgress: { workout: number; meals: number; water: number }; level: number; currentExp: number; nextLevelExp: number; dayStreak: number; earnedPoints: number; activityDates?: string[]; accountCreatedAt?: string | null; questWeeks?: { plan: number; challenges: number }; personalQuestsCompleted?: number };
export type RankerTier = 'hold-throne' | 'take-throne' | 'podium' | 'climb';
/** A weekly challenge for last week's top finishers; null when the user has none this week. */
export type RankerQuestView = {
  current: { week: string; tier: RankerTier; startRank: number; startPoints: number; targetRank: number } | null;
  live: { rank: number; points: number; onTrack: boolean; rivalName?: string; rivalRank?: number; rivalPoints?: number } | null;
  last: { week: string; tier: RankerTier; outcome: 'won' | 'lost' | 'void'; finalRank?: number; penalty?: number } | null;
  penalty: { week: string; points: number } | null;
  completions: number; streak: number; endsAt: string;
};
export type ActivityResponse = { rankerQuest?: RankerQuestView | null; state: ActivityState; dailyMissions: DailyMission[]; personalQuests?: DailyMission[]; personalQuestLog?: QuestLogEntry[]; weeklyChallenges?: DailyMission[]; badges: ActivityBadge[] };
const empty: ActivityResponse = { state: { timezone: 'UTC', questProgress: { workout: 0, meals: 0, water: 0 }, level: 1, currentExp: 0, nextLevelExp: 100, dayStreak: 0, earnedPoints: 0 }, dailyMissions: [], badges: [] };
const load = (force?: boolean) => api.getActivity(force);
export function useActivity() {
  const { data, loading, error, refresh } = useAppResource<ActivityResponse>('activity', load);
  const result = data ?? empty;
  return { activity: { ...empty.state, ...result.state }, dailyMissions: result.dailyMissions ?? [], // undefined means the server has not sent quests yet (offline or not synced); [] means none apply.
  personalQuests: result.personalQuests, personalQuestLog: result.personalQuestLog ?? [], rankerQuest: result.rankerQuest ?? null, weeklyChallenges: result.weeklyChallenges ?? [], badges: result.badges ?? [], loading, error, refresh };
}
