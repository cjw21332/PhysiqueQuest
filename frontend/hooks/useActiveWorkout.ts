'use client';
import { useEffect, useState } from 'react';
import { api, deviceCache, type WorkoutSessionRecord } from '../lib/api';

/** The unfinished workout, if any, including one that only exists on this device. A failed check keeps the last known answer. */
export function useActiveWorkout() {
  const [workout, setWorkout] = useState<WorkoutSessionRecord | null>(null);
  useEffect(() => {
    let active = true;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      void api.getActiveWorkout().then(row => { if (active) setWorkout(row?._id && row.status === 'active' ? row : null); }).catch(() => {});
    };
    const saved = deviceCache.get<WorkoutSessionRecord | null>('active-workout').data;
    if (saved?.status === 'active') setWorkout(saved);
    check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { active = false; window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, []);
  return workout;
}
