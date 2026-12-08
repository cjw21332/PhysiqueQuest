type BodyProfile = { age?: string | number; weight?: string | number; weightUnit?: string; height?: string | number; heightUnit?: string; heightInches?: string | number; gender?: string; activity?: string };

// Same multipliers and offsets as Scan › Dietary plan and the backend formula fallback (backend/src/nutrition/dietary-formula.ts).
const ACTIVITY: Record<string, number> = { Sedentary: 1.2, Light: 1.375, Moderate: 1.55, Active: 1.725, Athlete: 1.9 };
const GOAL_OFFSET = { loss: -450, bulk: 300, muscle: 500, maintain: 0 } as const;

function goalKind(goal: string): keyof typeof GOAL_OFFSET {
  const text = goal.toLowerCase();
  if (/loss|lose|cut|fat/.test(text)) return 'loss';
  if (/bulk|gain/.test(text)) return 'bulk';
  if (/muscle|hypertrophy|strength/.test(text)) return 'muscle';
  return 'maintain';
}

/** Mifflin-St Jeor daily calorie estimate for a goal, or null when the profile lacks adult measurements. */
export function goalCalorieEstimate(profile: BodyProfile, goal: string): number | null {
  const age = Number(profile.age);
  const kg = Number(profile.weight) * (profile.weightUnit === 'lbs' ? 0.453592 : 1);
  const cm = profile.heightUnit === 'ft & in.' ? (Number(profile.height) * 12 + Number(profile.heightInches || 0)) * 2.54 : Number(profile.height);
  if (!(age >= 18) || !(kg > 0) || !(cm > 0) || !goal) return null;
  const sex = profile.gender === 'Male' ? 5 : profile.gender === 'Female' ? -161 : -78;
  const maintenance = (10 * kg + 6.25 * cm - 5 * age + sex) * (ACTIVITY[profile.activity ?? ''] ?? 1.55);
  return Math.min(5000, Math.max(1200, Math.round((maintenance + GOAL_OFFSET[goalKind(goal)]) / 10) * 10));
}

/** Weekly change implied by reaching the target by the date (same unit as the weights), plus whether it exceeds ~1% of body weight per week. */
export function goalPace(current: number, target: number, targetDate: string, today: string) {
  if (!(current > 0) || !(target > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return null;
  const weeks = (Date.parse(`${targetDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / (7 * 86_400_000);
  const change = target - current;
  if (weeks <= 0) return { remaining: Math.abs(change), perWeek: null, fast: false, past: true, days: 0 };
  const perWeek = Math.abs(change) / weeks;
  return { remaining: Math.abs(change), perWeek: Math.round(perWeek * 10) / 10, fast: perWeek > current * 0.01, past: false, days: Math.round(weeks * 7) };
}
