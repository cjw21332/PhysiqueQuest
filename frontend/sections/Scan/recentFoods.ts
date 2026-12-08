type LoggedFood = { name?: string; date?: string; time?: string };

/** Foods logged in the last `days` days, most frequent first, ties broken by most recent. Built from the account's meal diary. */
export function recentFoodNames(meals: readonly LoggedFood[], today: string, limit = 6, days = 30): string[] {
  const since = new Date(`${today}T00:00:00Z`).getTime() - days * 86_400_000;
  const stats = new Map<string, { name: string; count: number; last: string }>();
  for (const meal of meals) {
    const name = meal.name?.trim();
    if (!name || !meal.date || new Date(`${meal.date}T00:00:00Z`).getTime() < since) continue;
    const key = name.toLowerCase(), stamp = `${meal.date} ${meal.time ?? ''}`;
    const entry = stats.get(key);
    if (!entry) stats.set(key, { name, count: 1, last: stamp });
    else { entry.count += 1; if (stamp > entry.last) { entry.last = stamp; entry.name = name; } }
  }
  return [...stats.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, limit).map(entry => entry.name);
}
