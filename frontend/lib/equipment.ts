// One equipment list for setup, the library filter and plan matching. Every option maps to equipment in the
// exercise catalog (backend EQUIPMENT in exercisedb.service.ts); Pull-up bar is matched by move name instead.
// Values are what profiles store (older saves keep working); labels are what people see.
export type EquipmentCategory = 'Bars' | 'Free weights' | 'Machines' | 'Cardio' | 'Conditioning' | 'Bodyweight & accessories';
export type EquipmentChoice = { value: string; label: string; detail: string; icon: string; category?: EquipmentCategory };

export const FULL_GYM = 'Full gym';

export const EQUIPMENT_CATEGORIES: EquipmentCategory[] = ['Bars', 'Free weights', 'Machines', 'Cardio', 'Conditioning', 'Bodyweight & accessories'];

export const EQUIPMENT_CHOICES: EquipmentChoice[] = [
  { value: FULL_GYM, label: 'Full Gym', detail: 'Every item below', icon: 'eq-full-gym' },
  { value: 'Barbell', label: 'Barbell', detail: 'Straight or Olympic bar and plates', icon: 'eq-barbell', category: 'Bars' },
  { value: 'EZ bar', label: 'EZ Bar', detail: 'Angled curl bar', icon: 'eq-ez-bar', category: 'Bars' },
  { value: 'Trap bar', label: 'Trap Bar', detail: 'Hex bar for deadlifts and carries', icon: 'eq-trap-bar', category: 'Bars' },
  { value: 'Pull-up bar', label: 'Pull-Up Bar', detail: 'Pull-ups, chin-ups, hangs', icon: 'eq-pullup-bar', category: 'Bars' },
  { value: 'Dumbbells', label: 'Dumbbell', detail: 'Fixed or adjustable pair', icon: 'eq-dumbbell', category: 'Free weights' },
  { value: 'Kettlebell', label: 'Kettlebell', detail: 'Swings, goblet squats, carries', icon: 'eq-kettlebell', category: 'Free weights' },
  { value: 'Weight plate', label: 'Weight Plate', detail: 'Loaded or weighted moves', icon: 'eq-weight-plate', category: 'Free weights' },
  { value: 'Medicine ball', label: 'Medicine Ball', detail: 'Throws, slams, twists', icon: 'eq-medicine-ball', category: 'Free weights' },
  { value: 'Cable', label: 'Cable', detail: 'Pulley station with handles', icon: 'eq-cable', category: 'Machines' },
  { value: 'Smith machine', label: 'Smith Machine', detail: 'Bar on fixed rails', icon: 'eq-smith-machine', category: 'Machines' },
  { value: 'Machine', label: 'Machine', detail: 'Plate-loaded or pin-select', icon: 'eq-machine', category: 'Machines' },
  { value: 'Sled', label: 'Sled', detail: 'Push and pull sled work', icon: 'eq-sled', category: 'Conditioning' },
  { value: 'Assisted machine', label: 'Assisted Machine', detail: 'Assisted pull-ups and dips', icon: 'eq-assisted-machine', category: 'Machines' },
  { value: 'Suspension trainer', label: 'Suspension Trainer', detail: 'TRX-style straps', icon: 'eq-suspension-trainer', category: 'Bodyweight & accessories' },
  { value: 'Stationary bike', label: 'Stationary Bike', detail: 'Upright or spin bike', icon: 'eq-stationary-bike', category: 'Cardio' },
  { value: 'Elliptical', label: 'Elliptical', detail: 'Low-impact cardio machine', icon: 'eq-elliptical', category: 'Cardio' },
  { value: 'Stair climber', label: 'Stair Climber', detail: 'Stepmill or stair machine', icon: 'eq-stair-climber', category: 'Cardio' },
  { value: 'SkiErg', label: 'SkiErg', detail: 'Ski ergometer', icon: 'eq-skierg', category: 'Cardio' },
  { value: 'Arm bike', label: 'Arm Bike', detail: 'Upper-body ergometer', icon: 'eq-arm-bike', category: 'Cardio' },
  { value: 'Bodyweight only', label: 'Bodyweight', detail: 'No equipment needed', icon: 'eq-bodyweight', category: 'Bodyweight & accessories' },
  { value: 'Resistance bands', label: 'Resistance Band', detail: 'Loop or handled bands', icon: 'eq-band', category: 'Bodyweight & accessories' },
  { value: 'Stability ball', label: 'Stability Ball', detail: 'Swiss or exercise ball', icon: 'eq-stability-ball', category: 'Bodyweight & accessories' },
  { value: 'BOSU ball', label: 'BOSU Ball', detail: 'Half-dome balance trainer', icon: 'eq-bosu', category: 'Bodyweight & accessories' },
  { value: 'Foam roller', label: 'Foam Roller', detail: 'Mobility and recovery', icon: 'eq-foam-roller', category: 'Bodyweight & accessories' },
  { value: 'Ab wheel', label: 'Ab Wheel', detail: 'Roll-outs for the core', icon: 'eq-ab-wheel', category: 'Bodyweight & accessories' },
  { value: 'Battle rope', label: 'Battle Rope', detail: 'Waves and slams', icon: 'eq-battle-rope', category: 'Conditioning' },
  { value: 'Towel', label: 'Towel', detail: 'Towel rows and slides', icon: 'eq-towel', category: 'Bodyweight & accessories' },
  { value: 'Massage ball', label: 'Massage Ball', detail: 'Tennis or lacrosse ball', icon: 'eq-massage-ball', category: 'Bodyweight & accessories' },
  { value: 'Tire', label: 'Tire', detail: 'Tire flips', icon: 'eq-tire', category: 'Conditioning' },
  { value: 'Sledgehammer', label: 'Sledgehammer', detail: 'Tire slams', icon: 'eq-sledgehammer', category: 'Conditioning' },
];

const key = (value: string) => value.toLowerCase().replace(/ only$/, '').replace(/s$/, '').trim();

/** Display label for a stored or catalog equipment value; unknown values pass through unchanged. */
export function equipmentLabel(value: string) {
  return EQUIPMENT_CHOICES.find(choice => key(choice.value) === key(value) || key(choice.label) === key(value))?.label ?? value;
}

/** The equipment's own icon, so rows and chips show the gear they use. */
export function equipmentIcon(value?: string) {
  return EQUIPMENT_CHOICES.find(choice => value && (key(choice.value) === key(value) || key(choice.label) === key(value)))?.icon ?? 'eq-dumbbell';
}

/** True when the owned list covers an exercise's equipment. Bodyweight always fits; Full gym (or nothing chosen) fits everything. */
export function ownsEquipment(owned: string[], exerciseEquipment: string) {
  if (!owned.length || owned.includes(FULL_GYM) || key(exerciseEquipment) === 'bodyweight') return true;
  return owned.some(value => key(value) === key(exerciseEquipment));
}

/** Full gym is exclusive: choosing it clears the rest, and choosing anything else clears it. */
export function toggleEquipmentChoice(current: string[], value: string) {
  if (value === FULL_GYM) return current.includes(FULL_GYM) ? [] : [FULL_GYM];
  return current.includes(value) ? current.filter(item => item !== value) : [...current.filter(item => item !== FULL_GYM), value];
}
