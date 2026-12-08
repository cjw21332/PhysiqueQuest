'use client';

import { useCallback } from 'react';
import { api, type ScannedItem } from '../lib/api';
import type { FoodEntry, MealName } from '../sections/Scan/types';
import { formatLocalDate } from '../lib/localDate.mjs';
import { useAppResource } from './useAppResource';

export type DietaryPlan = { goal: string; calories: number; protein: number; carbs: number; fat: number; activity?: string; startedAt?: string };
type ServerNutrition = { meals: FoodEntry[]; water: { date: string; glasses: number }[]; dietaryPlan?: DietaryPlan | null; previousCalorieTarget?: number | null };
const load = (force?: boolean) => api.getNutrition(force);

/** Nutrition for one day (default today): meals and water are read and logged on that day. */
export function useNutrition(date?: string) {
  const day = date ?? formatLocalDate();
  const { data, loading, error, refresh } = useAppResource<ServerNutrition>('nutrition', load);
  const addMeal = useCallback(async (meal: Omit<FoodEntry, 'id' | 'date'>) => {
    await api.addMeal({ ...meal, date: day });
  }, [day]);
  const addMealsFromScan = useCallback(async (payload: { items: ScannedItem[]; meal: MealName; idempotency_key?: string; date?: string; time?: string }) => {
    await api.addMealsFromScan({ ...payload, date: payload.date ?? day, time: payload.time ?? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) });
  }, [day]);
  const updateMeal = useCallback(async (id: string, meal: Partial<FoodEntry>) => { await api.updateMeal(id, meal); }, []);
  const deleteMeal = useCallback(async (id: string) => { await api.deleteMeal(id); }, []);
  const setWater = useCallback(async (glasses: number) => { await api.setWater({ date: day, glasses }); }, [day]);
  return { dietaryPlan: data?.dietaryPlan ?? null, previousCalorieTarget: data?.previousCalorieTarget ?? null, meals: data?.meals ?? [], water: data?.water?.find(entry => entry.date === day)?.glasses ?? 0, waterLog: data?.water ?? [], loading, error, refresh, addMeal, addMealsFromScan, updateMeal, deleteMeal, setWater };
}
