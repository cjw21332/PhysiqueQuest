// Worker copies of the Nest DTOs for profile, settings and progress (backend/src/*/dto). Property order and
// rule order follow the DTO source; test/validate.test.ts checks them against fixtures from the real DTOs.
import { emptyToUndefined, r, trim, type Field, type Schema } from '../http/validate';

/** Object.keys(TRAINING_SPLITS) in backend/src/coach/coach-planner.ts, in its order. */
export const TRAINING_SPLIT_IDS = ['fb-1', 'fb-ab-2', 'ppl-3', 'fb-4', 'fb-hf', 'ul-6', 'ul-2', 'fbeod', 'fb-u-l-3', 'u-l-fb-3', 'u-l-u-3', 'l-u-l-3', 'fb-strength-3', 'ul-4', 'ant-post-4', 'phul-4', 'push-pull-2', 'push-pull-4', 'ppl-fb-4', 'bro-4', 'torso-limbs-4', 'ppl-ul-5', 'arnold-ul-5', 'phat-5', 'bro-5', 'ppl-6', 'arnold-6', 'ppl-arnold-6', 'arnold-golden-era', 'ronnie-heavy-mass', 'dorian-hit', 'mentzer-heavy-duty', 'reeves-classic', 'zane-symmetry', 'cbum-classic', 'sulek-volume', 'knee-friendly-3', 'back-care-3', 'shoulder-safe-3', 'heart-healthy-3', 'asthma-friendly-3'] as const;

const opt = (field: Field): Field => ({ ...field, optional: true });
const numberString = (transform?: Field['transform']): Field => ({ transform, rules: [r.isNumberString()] });
const unit = ['cm', 'inch'];
const stringList = (max: number, min?: number, eachMax?: number): Field => ({
  rules: [r.isArray(), ...(min ? [r.arrayMinSize(min)] : []), r.arrayMaxSize(max), r.each(r.isString()), ...(eachMax ? [r.each(r.maxLength(eachMax))] : [])],
});
const text = (max: number, min?: number, transform?: Field['transform']): Field => ({ transform, rules: [r.isString(), ...(min ? [r.minLength(min)] : []), r.maxLength(max)] });

export const CreateProfile: Schema = {
  name: text(100, 1, trim),
  age: numberString(),
  height: numberString(),
  heightInches: opt(numberString(emptyToUndefined)),
  heightUnit: { rules: [r.isIn(['cm', 'ft & in.'])] },
  weight: numberString(),
  weightUnit: { rules: [r.isIn(['kg', 'lbs'])] },
  gender: { rules: [r.isIn(['Male', 'Female', 'Other'])] },
  chest: opt(numberString(emptyToUndefined)),
  waist: opt(numberString(emptyToUndefined)),
  arms: opt(numberString(emptyToUndefined)),
  chestUnit: opt({ rules: [r.isIn(unit)] }),
  waistUnit: opt({ rules: [r.isIn(unit)] }),
  armsUnit: opt({ rules: [r.isIn(unit)] }),
  measurementUnit: opt({ rules: [r.isIn(unit)] }),
  activity: { rules: [r.isIn(['Sedentary', 'Light', 'Moderate', 'Active', 'Athlete'])] },
  goal: text(80, 1),
  targetWeight: opt(numberString(emptyToUndefined)),
  targetDate: opt({ transform: emptyToUndefined, rules: [r.isDateString()] }),
  seriousness: opt(text(40)),
  equipment: stringList(40, 1),
  days: stringList(7, 1),
  duration: text(30, 1),
  split: opt({ rules: [r.isIn(TRAINING_SPLIT_IDS)] }),
  conditions: stringList(30),
  healthNotes: opt(text(500)),
  contactName: opt(text(100, 1, trim)),
  contactPhone: opt(text(30, 3)),
  contactRelationship: opt({ rules: [r.isIn(['Parent', 'Partner', 'Sibling', 'Friend', 'Other'])] }),
  injuries: opt(stringList(30, undefined, 80)),
  healthRisks: opt(stringList(30, undefined, 80)),
  healthConsentAt: opt({ rules: [r.isDateString()] }),
};

export const UpdateProfile: Schema = {
  name: opt(text(100, 1)),
  age: opt(numberString()),
  height: opt(numberString()),
  heightInches: opt(numberString(emptyToUndefined)),
  heightUnit: opt({ rules: [r.isIn(['cm', 'ft & in.'])] }),
  weight: opt(numberString()),
  weightUnit: opt({ rules: [r.isIn(['kg', 'lbs'])] }),
  gender: opt({ rules: [r.isIn(['Male', 'Female', 'Other'])] }),
  chest: opt(numberString(emptyToUndefined)),
  waist: opt(numberString(emptyToUndefined)),
  arms: opt(numberString(emptyToUndefined)),
  chestUnit: opt({ rules: [r.isIn(unit)] }),
  waistUnit: opt({ rules: [r.isIn(unit)] }),
  armsUnit: opt({ rules: [r.isIn(unit)] }),
  measurementUnit: opt({ rules: [r.isIn(unit)] }),
  activity: opt({ rules: [r.isIn(['Sedentary', 'Light', 'Moderate', 'Active', 'Athlete'])] }),
  goal: opt(text(80)),
  targetWeight: opt(numberString(emptyToUndefined)),
  targetDate: opt({ transform: emptyToUndefined, rules: [r.isDateString()] }),
  seriousness: opt(text(40)),
  equipment: opt(stringList(40)),
  days: opt(stringList(7)),
  duration: opt(text(30)),
  split: opt({ rules: [r.isIn([...TRAINING_SPLIT_IDS, ''])] }),
  restSeconds: opt({ rules: [r.isIn([0, 90, 120, 180])] }),
  conditions: opt(stringList(30)),
  healthNotes: opt(text(500)),
  contactName: opt(text(100, 1)),
  contactPhone: opt(text(30, 3)),
  contactRelationship: opt({ rules: [r.isIn(['Parent', 'Partner', 'Sibling', 'Friend', 'Other'])] }),
  injuries: opt(stringList(30, undefined, 80)),
  healthRisks: opt(stringList(30, undefined, 80)),
  healthConsentAt: opt({ rules: [r.isDateString()] }),
};

export const ProfilePhoto: Schema = {
  photo: { rules: [r.isString(), r.maxLength(700000), r.matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/)] },
};

const target = (min: number, max: number): Field => ({ rules: [r.isInt(), r.min(min), r.max(max)] });
export const UpdateSettings: Schema = {
  values: {
    nested: {
      nutritionTargets: opt({ nested: { calories: target(1, 10000), protein: target(0, 1000), carbs: target(0, 2000), fats: target(0, 1000) } }),
      inactivity: opt({ rules: [r.isBoolean()] }),
      alarmVolume: opt({ rules: [r.isBoolean()] }),
      showLeaderboard: opt({ rules: [r.isBoolean()] }),
      threshold: opt({ rules: [r.isIn([30, 45, 60])] }),
      notifications: opt({ rules: [r.isBoolean()] }),
    },
  },
};

export const CreateProgress: Schema = {
  metric: { rules: [r.isIn(['weight', 'chest', 'waist', 'arms', 'benchPress'])] },
  value: { rules: [r.isNumber(), r.min(0.1), r.max(1000)] },
  unit: { rules: [r.isIn(['kg', 'lb', 'cm', 'in'])] },
  measuredAt: { rules: [r.isDateString({ strict: true, strictSeparator: true })] },
};
