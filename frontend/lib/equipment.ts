// One equipment list for setup, the library filter and plan matching: Full gym plus the ten items Bitalyze uses, in its order.
// Values are what profiles store (older saves keep working); labels are what people see.
export type EquipmentChoice = { value: string; label: string; detail: string; icon: string };

export const FULL_GYM = 'Full gym';

export const EQUIPMENT_CHOICES: EquipmentChoice[] = [
  { value: FULL_GYM, label: 'Full Gym', detail: 'Every item below', icon: 'library-dumbbells' },
  { value: 'Barbell', label: 'Barbell', detail: 'Straight bar and plates', icon: 'barbell' },
  { value: 'Dumbbells', label: 'Dumbbell', detail: 'Fixed or adjustable pair', icon: 'dumbbell' },
  { value: 'Bodyweight only', label: 'Bodyweight', detail: 'No equipment needed', icon: 'user' },
  { value: 'Kettlebell', label: 'Kettlebell', detail: 'Swings, goblet squats, carries', icon: 'kettlebell' },
  { value: 'Cable', label: 'Cable', detail: 'Pulley station with handles', icon: 'cable' },
  { value: 'Machine', label: 'Machine', detail: 'Plate-loaded or pin-select', icon: 'machine' },
  { value: 'Smith machine', label: 'Smith Machine', detail: 'Bar on fixed rails', icon: 'smith-machine' },
  { value: 'EZ bar', label: 'EZ Bar', detail: 'Angled curl bar', icon: 'ez-bar' },
  { value: 'Pull-up bar', label: 'Pull-Up Bar', detail: 'Pull-ups, chin-ups, hangs', icon: 'pullup-bar' },
  { value: 'Resistance bands', label: 'Resistance Band', detail: 'Loop or handled bands', icon: 'band' },
];

const key = (value: string) => value.toLowerCase().replace(/ only$/, '').replace(/s$/, '').trim();

/** Display label for a stored or catalog equipment value; unknown values pass through unchanged. */
export function equipmentLabel(value: string) {
  return EQUIPMENT_CHOICES.find(choice => key(choice.value) === key(value) || key(choice.label) === key(value))?.label ?? value;
}

/** True when the owned list covers an exercise's equipment. Bodyweight always fits; Full gym (or nothing chosen) fits everything. */
/** The equipment's own icon, so rows and chips show the gear they use. */
export function equipmentIcon(value?: string) {
  return EQUIPMENT_CHOICES.find(choice => value && (key(choice.value) === key(value) || key(choice.label) === key(value)))?.icon ?? 'dumbbell';
}

export function ownsEquipment(owned: string[], exerciseEquipment: string) {
  if (!owned.length || owned.includes(FULL_GYM) || key(exerciseEquipment) === 'bodyweight') return true;
  return owned.some(value => key(value) === key(exerciseEquipment));
}

/** Full gym is exclusive: choosing it clears the rest, and choosing anything else clears it. */
export function toggleEquipmentChoice(current: string[], value: string) {
  if (value === FULL_GYM) return current.includes(FULL_GYM) ? [] : [FULL_GYM];
  return current.includes(value) ? current.filter(item => item !== value) : [...current.filter(item => item !== FULL_GYM), value];
}
