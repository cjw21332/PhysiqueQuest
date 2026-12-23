// What the phone shows outside the app: today's nutrition on the lock screen and the daily check-in.
// The page only sends numbers and times. Every word is written here, so a page can never put its own text on a lock screen.
export const NUTRITION_ID = 'nutrition-today';
export const CHECK_IN_ID = 'daily-check-in';
export const CHECK_IN = { title: 'Daily check-in', body: 'Review your workout, meals and goals for today.' };
/** Replaces the card at midnight. It repeats every night, so it holds no date and no numbers. */
export const NEW_DAY = { title: 'New day', body: 'Log a meal to see your numbers.' };
export const TEST_ALERT = { title: 'Alerts are working', body: 'PhysiqueQuest alerts look like this.' };

const amount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100_000 ? Math.round(value) : null;
const show = value => value.toLocaleString('en-US');

/**
 * Today's card. Null when any number is missing: unknown must never read as zero.
 * The words are for phones that only take text; our Android app draws `data` itself (NutritionCard.kt).
 */
export function nutritionCard(message) {
  const read = from => Object.fromEntries(['calories', 'protein', 'carbs', 'fats'].map(key => [key, amount(from?.[key])]));
  const eaten = read(message), targets = read(message?.targets);
  const day = new Date(`${message?.day}T12:00:00`), partial = message?.partial === true;
  if ([...Object.values(eaten), ...Object.values(targets)].includes(null) || targets.calories === 0 || Number.isNaN(day.getTime())) return null;
  const { calories, protein, carbs, fats } = eaten;
  return {
    data: { day: message.day, partial, ...eaten, targets },
    title: `${partial ? 'At least ' : ''}${show(calories)} of ${show(targets.calories)} kcal`,
    body: `Protein ${show(protein)} · Carbs ${show(carbs)} · Fats ${show(fats)} g`,
    subtitle: day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
  };
}

/** When to remind, or null for "do not". */
export function checkInTime(message) {
  const { enabled, hour, minute } = message ?? {};
  return enabled === true && Number.isInteger(hour) && hour >= 0 && hour <= 23 && Number.isInteger(minute) && minute >= 0 && minute <= 59 ? { hour, minute } : null;
}

/** The page a tapped notification opens. Chosen by its identifier, never by what it carries. */
export const noticePath = identifier => identifier === NUTRITION_ID ? '/scan' : '/home/notifications';
