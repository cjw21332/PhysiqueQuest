// Worker copies of backend/src/nutrition/dto/nutrition.dto.ts (MealDto, WaterDto, DietaryPlanDto), checked against
// fixtures generated from the real DTOs (test/validate.test.ts).
import { r, trim, type Field, type Schema } from '../http/validate';

const opt = (field: Field): Field => ({ ...field, optional: true });
const num = (min: number, max?: number): Field => opt({ rules: [r.isNumber(), r.min(min), ...(max === undefined ? [] : [r.max(max)])] });
const text = (max: number): Field => opt({ rules: [r.isString(), r.maxLength(max)] });
const day = [r.matches(/^\d{4}-\d{2}-\d{2}$/), r.isDateString({ strict: true, strictSeparator: true })];

export const Meal: Schema = {
  saturatedFat: num(0, 10000000), transFat: num(0, 10000000), fiber: num(0, 10000000), sugars: num(0, 10000000),
  addedSugar: num(0, 10000000), sodium: num(0, 10000000), cholesterol: num(0, 10000000),
  brand: text(120),
  servingQuantity: num(0.000001, 100000),
  servingUnit: opt({ rules: [r.isIn(['g', 'ml'])] }),
  estWeightG: num(0.000001, 100000),
  servingSizeG: num(0.000001, 100000),
  barcode: opt({ rules: [r.isString(), r.matches(/^(?:\d{8}|\d{12,14})$/)] }),
  id: text(80),
  name: { transform: trim, rules: [r.isString(), r.minLength(1), r.maxLength(120)] },
  meal: { rules: [r.isIn(['Breakfast', 'Lunch', 'Snack', 'Dinner'])] },
  calories: num(0),
  detail: text(240), time: text(20), source: text(30),
  protein: num(0), carbs: num(0), fat: num(0),
  fdcId: opt({ rules: [r.isInt(), r.min(1)] }),
  date: opt({ rules: [r.isString(), ...day] }),
};

const source = (): Field => ({ rules: [r.isIn(['user_confirmed', 'visually_identified', 'estimated', 'unknown'])] });
const bool = (): Field => opt({ rules: [r.isBoolean()] });
const nullOnly = (): Field => opt({ rules: [r.isIn([null])] });
const texts = (count: number): Field => opt({ rules: [r.isArray(), r.arrayMaxSize(count), r.each(r.isString()), r.each(r.maxLength(120))] });
/** MealFromScanDto. Key order is the DTO's: the save hash is taken over this object. */
const ScannedMealItem: Schema = {
  evidence: opt({ nested: { name: source(), quantity: source(), preparation: source(), added_oil: source() } }),
  evidence_ref: text(2048), preparation_correction: text(120), added_oil_correction: text(200),
  entered_quantity: num(0.000001, 5000), entered_unit: opt({ rules: [r.isIn(['g', 'kg', 'oz', 'lb'])] }),
  food_name: { transform: trim, rules: [r.isString(), r.minLength(1), r.maxLength(120)] },
  found: { rules: [r.isBoolean()] },
  fdc_id: opt({ rules: [r.isInt(), r.min(1)] }),
  nutrition_ref: text(2048), nutrition_source: text(800), reference_ingredients: texts(20), description: text(240),
  kcal: num(0), protein_g: num(0), carbs_g: num(0), fat_g: num(0),
  est_weight_g: num(0, 5000), confidence: num(0, 1), localName: text(120), searchTerms: texts(8), isComposite: bool(), portionDescription: text(120),
  identification_method: opt({ rules: [r.isIn(['ai', 'manual', 'corrected'])] }), weight_corrected: bool(),
  portion_method: opt({ rules: [r.isIn(['visual_estimate'])] }),
  portion_confidence: nullOnly(), region_confidence: nullOnly(), weight_min_g: nullOnly(), weight_max_g: nullOnly(),
  per_100g: opt({ nested: { kcal: num(0), protein_g: num(0), carbs_g: num(0), fat_g: num(0), fiber_g: num(0) } }),
};
export const MealFromScan: Schema = {
  idempotency_key: opt({ rules: [r.isString(), r.matches(/^[A-Za-z0-9_-]{16,80}$/)] }),
  items: { rules: [r.isArray(), r.arrayMaxSize(50)], nested: ScannedMealItem, nestedEach: true },
  meal: { rules: [r.isIn(['Breakfast', 'Lunch', 'Snack', 'Dinner'])] },
  date: opt({ rules: [r.isString(), ...day] }),
  time: text(20),
};

export const Water: Schema = {
  date: { rules: [r.isString(), ...day] },
  glasses: { rules: [r.isInt(), r.min(0), r.max(30)] },
};

const pct = (): Field => ({ rules: [r.isInt(), r.min(1), r.max(80)] });
export const DietaryPlan: Schema = {
  goal: { rules: [r.isIn(['Clean Bulk', 'Weight Loss', 'Maintenance', 'Hypertrophy'])] },
  calories: { rules: [r.isInt(), r.min(1000), r.max(6000)] },
  protein: pct(), carbs: pct(), fat: pct(),
  activity: opt({ rules: [r.isIn(['Sedentary', 'Light', 'Moderate', 'Active', 'Athlete'])] }),
  startedAt: opt({ rules: [r.isDateString()] }),
};
