// Same multipliers and goal offsets as frontend/sections/Scan/DietaryPlan.tsx, so the fallback matches the on-screen maintenance estimate.
const ACTIVITY: Record<string, number> = { Sedentary: 1.2, Light: 1.375, Moderate: 1.55, Active: 1.725, Athlete: 1.9 };
const OFFSET = { 'Clean Bulk': 300, 'Weight Loss': -450, Maintenance: 0, Hypertrophy: 500 } as const;
const MACROS = { 'Clean Bulk': [25, 50, 25], 'Weight Loss': [35, 40, 25], Maintenance: [30, 45, 25], Hypertrophy: [30, 45, 25] } as const;
type PlanGoal = keyof typeof OFFSET;

export type FormulaProfile = { age?: unknown; height?: unknown; heightInches?: unknown; heightUnit?: unknown; weight?: unknown; weightUnit?: unknown; gender?: unknown; activity?: unknown; goal?: unknown };

export function planGoalFromProfile(goal: unknown): PlanGoal {
  const text = String(goal ?? '').toLowerCase();
  if (/loss|lose|cut|fat/.test(text)) return 'Weight Loss';
  if (/bulk|gain/.test(text)) return 'Clean Bulk';
  if (/muscle|hypertrophy|strength/.test(text)) return 'Hypertrophy';
  return 'Maintenance';
}

/** Mifflin-St Jeor estimate used when the AI recommendation is unavailable. Returns null when the profile cannot support it. */
export function formulaRecommendation(profile: FormulaProfile) {
  const age = Number(profile.age);
  const weight = Number(profile.weight) * (profile.weightUnit === 'lbs' ? 0.453592 : 1);
  const height = profile.heightUnit === 'ft & in.' ? (Number(profile.height) * 12 + Number(profile.heightInches || 0)) * 2.54 : Number(profile.height);
  if (!(age >= 18) || !(weight > 0) || !(height > 0)) return null;
  const sexConstant = profile.gender === 'Male' ? 5 : profile.gender === 'Female' ? -161 : -78; // 'Other': midpoint of the two
  const maintenance = (10 * weight + 6.25 * height - 5 * age + sexConstant) * (ACTIVITY[String(profile.activity)] ?? 1.55);
  const goal = planGoalFromProfile(profile.goal);
  const calories = Math.min(5000, Math.max(1200, Math.round((maintenance + OFFSET[goal]) / 10) * 10));
  const [protein, carbs, fat] = MACROS[goal];
  return { goal, calories, protein, carbs, fat, source: 'formula' as const };
}
