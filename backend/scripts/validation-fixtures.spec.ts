/**
 * Writes validation fixtures for the Cloudflare Worker port (workers/api/test/fixtures/validation/*.json):
 * the real Nest ValidationPipe run over crafted bodies, so the Worker's messages match word for word.
 * Runs only on demand:  DUMP_FIXTURES=1 npx vitest run scripts/validation-fixtures.spec.ts
 */
import { describe, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateProfileDto, UpdateProfileDto } from '../src/profile/dto/profile.dto.js';
import { ProfilePhotoDto } from '../src/profile/profile.controller.js';
import { UpdateSettingsDto } from '../src/settings/dto/settings.dto.js';
import { CreateProgressDto } from '../src/progress/dto/progress.dto.js';
import { DietaryPlanDto, MealDto, MealFromScanDto, WaterDto } from '../src/nutrition/dto/nutrition.dto.js';
import { ApplyRecordingDto, CancelWorkoutDto, CompleteWorkoutDto, CreateWorkoutDto, PauseWorkoutDto, RecordedWorkoutDto, SaveSetDto, UpdateRoutineDto } from '../src/workouts/dto/workout.dto.js';

const OUT = new URL('../../workers/api/test/fixtures/validation/', import.meta.url);
type Body = Record<string, unknown>;

/** Every field: missing, null, wrong types, empty, too long, plus unknown keys top-level. */
function mutations(base: Body): Body[] {
  const out: Body[] = [base, {}, { ...base, unknownField: 1 }, { ...base, nested: { a: 1 } }];
  for (const key of Object.keys(base)) {
    const without = { ...base }; delete without[key];
    out.push(without);
    for (const value of [null, 123, '', 'x'.repeat(600), [1], ['ok'], true, '  padded  ', 'not-a-date', '2026-02-30', 45]) out.push({ ...base, [key]: value });
  }
  return out;
}

const profile: Body = {
  name: 'Lifter', age: '30', height: '175', heightUnit: 'cm', weight: '80', weightUnit: 'kg', gender: 'Male',
  activity: 'Moderate', goal: 'Build muscle', equipment: ['Barbell'], days: ['Mon', 'Wed'], duration: '45 min',
  conditions: [], contactName: 'Pat', contactPhone: '0917', split: 'ppl-3', heightInches: '', chest: '100', chestUnit: 'cm',
  targetDate: '2027-01-01', healthNotes: 'none', contactRelationship: 'Friend', injuries: ['knee'], healthConsentAt: '2026-12-01T00:00:00.000Z',
};
const update: Body = { ...profile, restSeconds: 90, split: '' };

const meal: Body = { name: ' Rice ', meal: 'Lunch', calories: 200, protein: 4, carbs: 45, fat: 0.5, detail: '1 cup', time: '12:30', source: 'Manual', id: 'm-1', date: '2026-12-10', brand: 'Acme', servingQuantity: 1, servingUnit: 'g', estWeightG: 150, servingSizeG: 150, barcode: '12345678', fdcId: 1001, saturatedFat: 0.1, sodium: 5 };
const exercise: Body = { exerciseId: 'bench', name: 'Bench press', equipment: 'Barbell', prescription: '3 × 8', sets: 3, trackingPresetId: 'p1' };
const setResult: Body = { setType: 'normal', rpe: 8.5, durationSeconds: 0, setId: 'bench:0', exerciseId: 'bench', setIndex: 0, reps: 8, loadKg: 60, loadValue: 60, loadUnit: 'kg', barWeightKg: 20, status: 'completed', source: 'manual', detectedReps: 8, side: 'left', algorithmVersion: 'v1', clipDurationSeconds: 12, trackingPresetId: 'p1',
  form: { full: 7, short: 1, clean: 6, flagged: [{ rep: 4, issues: ['knee_valgus'] }, { rep: 8, issues: ['depth', 'tempo'] }] } };
const formCases = [{ full: 7 }, { ...(setResult.form as Body), extra: 1 }, { ...(setResult.form as Body), clean: -1 }, { ...(setResult.form as Body), flagged: 'x' }, { ...(setResult.form as Body), flagged: [{ rep: 0, issues: ['tempo'] }] },
  { ...(setResult.form as Body), flagged: [{ rep: 1, issues: [] }] }, { ...(setResult.form as Body), flagged: [{ rep: 1, issues: ['<script>'] }] }, { ...(setResult.form as Body), flagged: Array(61).fill({ rep: 1, issues: ['tempo'] }) }, { full: 0, short: 0, clean: 0, flagged: [] }].map(form => ({ expectedRevision: 0, result: { ...setResult, form } }));
const nestedCases = (key: string, base: Body, child: Body) => [
  ...Object.keys(child).flatMap(k => [{ ...base, [key]: { ...child, [k]: null } }, { ...base, [key]: { ...child, [k]: 'x'.repeat(200) } }, { ...base, [key]: Object.fromEntries(Object.entries(child).filter(([c]) => c !== k)) }]),
  { ...base, [key]: { ...child, extra: 1 } }, { ...base, [key]: 'x' }, { ...base, [key]: null }, { ...base, [key]: [] },
];
const listCases = (key: string, base: Body, child: Body) => [
  ...Object.keys(child).flatMap(k => [{ ...base, [key]: [{ ...child, [k]: null }] }, { ...base, [key]: [{ ...child, [k]: 999 }] }]),
  { ...base, [key]: [{ ...child, extra: 1 }] }, { ...base, [key]: ['x'] }, { ...base, [key]: 'x' }, { ...base, [key]: [] },
];
const create: Body = { routineName: 'Push day', exerciseIds: ['bench'], startedAt: '2026-12-15T08:00:00.000Z', requestKey: 'req-12345', origin: 'planned', exercises: [exercise], programVersion: 'a'.repeat(64), dayIndex: 1, scheduledDate: '2026-12-15', timezone: 'Asia/Manila' };
const routine: Body = { routineName: 'Push', expectedRevision: 2, exercises: [{ name: 'Bench', equipment: 'Barbell', prescription: '3 × 8', sets: 3, exerciseId: 'bench', restBetweenSets: 90, restAfterExercise: 120 }] };
const apply: Body = { programVersion: 'a'.repeat(64), dayIndex: 1, scheduledDate: '2026-12-15', timezone: 'Asia/Manila', exerciseId: 'bench', exercises: [exercise] };
const complete: Body = { endedAt: '2026-12-15T09:00:00.000Z', durationSeconds: 3600, exerciseResults: [{ exerciseId: 'bench', reps: 24, loadKg: 60 }], expectedRevision: 3 };
const recorded: Body = { requestKey: 'rec-12345', exercise, result: setResult, performedAt: '2026-12-15T08:00:00.000Z', timezone: 'Asia/Manila' };
const scanned: Body = { food_name: ' Rice ', found: true, evidence: { name: 'visually_identified', quantity: 'estimated', preparation: 'unknown', added_oil: 'unknown' }, evidence_ref: 'ev1.a.b', preparation_correction: 'boiled', added_oil_correction: 'none', entered_quantity: 150, entered_unit: 'g', fdc_id: 1001, nutrition_ref: 'web:x', nutrition_source: 'USDA', reference_ingredients: ['rice'], description: 'Rice, cooked', kcal: 200, protein_g: 4, carbs_g: 45, fat_g: 0.5, est_weight_g: 150, confidence: 0.9, localName: 'kanin', searchTerms: ['rice'], isComposite: false, portionDescription: '1 cup', identification_method: 'ai', weight_corrected: false, portion_method: 'visual_estimate', portion_confidence: null, region_confidence: null, weight_min_g: null, weight_max_g: null, per_100g: { kcal: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3 } };
const fromScan: Body = { idempotency_key: 'a'.repeat(20), items: [scanned], meal: 'Lunch', date: '2026-12-10', time: '12:30' };
const cases: Array<[string, new () => object, Body[]]> = [
  ['CreateWorkoutDto', CreateWorkoutDto, [...mutations(create), ...listCases('exercises', create, exercise), { ...create, exerciseIds: ['a', 'a'] }, { ...create, exerciseIds: [''] }, { ...create, timezone: 'Mars/Base' }, { ...create, routineName: '   ' }, { ...create, startedAt: '2026-12-15 08:00:00Z' }]],
  ['PauseWorkoutDto', PauseWorkoutDto, [...mutations({ paused: true, occurredAt: '2026-12-15T08:30:00.000Z', expectedRevision: 1 }), { paused: 'yes', occurredAt: '2026-12-15' }]],
  ['SaveSetDto', SaveSetDto, [...formCases, ...mutations({ expectedRevision: 1, result: setResult }), ...nestedCases('result', { expectedRevision: 1 }, setResult), { expectedRevision: 1, result: { ...setResult, rpe: 8.25 } }, { expectedRevision: 1, result: { ...setResult, setIndex: 10 } }]],
  ['UpdateRoutineDto', UpdateRoutineDto, [...mutations(routine), ...listCases('exercises', routine, (routine.exercises as Body[])[0]), { ...routine, exercises: [{ exerciseId: 'row', restBetweenSets: 0, restAfterExercise: 0 }] }]],
  ['CancelWorkoutDto', CancelWorkoutDto, mutations({ expectedRevision: 0 })],
  ['ApplyRecordingDto', ApplyRecordingDto, [...mutations(apply), ...listCases('exercises', apply, exercise)]],
  ['CompleteWorkoutDto', CompleteWorkoutDto, [...mutations(complete), ...listCases('exerciseResults', complete, (complete.exerciseResults as Body[])[0])]],
  ['RecordedWorkoutDto', RecordedWorkoutDto, [...mutations(recorded), ...nestedCases('exercise', recorded, exercise), ...nestedCases('result', recorded, setResult)]],
  ['MealDto', MealDto, [...mutations(meal), { name: 'Egg', meal: 'Breakfast' }, { name: 'Egg', meal: 'Breakfast', calories: null, date: '2026-02-30' }, { name: 'Egg', meal: 'Breakfast', barcode: '1234567' }, { name: 'Egg', meal: 'Breakfast', servingQuantity: 0 }, { name: 'Egg', meal: 'Breakfast', fdcId: 1.5 }]],
  ['MealFromScanDto', MealFromScanDto, [...mutations(fromScan), ...listCases('items', fromScan, scanned),
    ...nestedCases('evidence', scanned, scanned.evidence as Body).map(item => ({ ...fromScan, items: [item] })), ...nestedCases('per_100g', scanned, scanned.per_100g as Body).map(item => ({ ...fromScan, items: [item] })),
    { ...fromScan, items: [{ ...scanned, searchTerms: ['x'.repeat(121)] }] }, { ...fromScan, items: [{ ...scanned, searchTerms: Array(9).fill('a') }] }, { ...fromScan, items: Array(51).fill({ food_name: 'Egg', found: false }) }]],
  ['WaterDto', WaterDto, [...mutations({ date: '2026-12-10', glasses: 8 }), { date: '2026-12-10', glasses: 31 }, { date: '2026-12-10', glasses: 2.5 }, { date: '2026-12-10T00:00:00Z', glasses: 1 }]],
  ['DietaryPlanDto', DietaryPlanDto, [...mutations({ goal: 'Maintenance', calories: 2200, protein: 30, carbs: 45, fat: 25, activity: 'Moderate', startedAt: '2026-12-01T00:00:00.000Z' }), { goal: 'Maintenance', calories: 999, protein: 0, carbs: 81, fat: 25 }, { goal: 'Bulk', calories: 2200.5, protein: 30, carbs: 45, fat: 25 }]],
  ['CreateProfileDto', CreateProfileDto, mutations(profile)],
  ['UpdateProfileDto', UpdateProfileDto, mutations(update)],
  ['ProfilePhotoDto', ProfilePhotoDto, [...mutations({ photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }), { photo: 'data:image/png;base64,AAAA' }, { photo: 'data:image/jpeg;base64,***' }]],
  ['UpdateSettingsDto', UpdateSettingsDto, [
    {}, { values: {} }, { values: null }, { values: 'x' }, { values: [] }, { values: { foo: 1 } }, { values: { threshold: 45 } }, { values: { threshold: 31 } },
    { values: { threshold: '45' } }, { values: { inactivity: true, alarmVolume: false, showLeaderboard: true, notifications: false } }, { values: { inactivity: 'yes' } },
    { values: { nutritionTargets: { calories: 2000, protein: 150, carbs: 200, fats: 70 } } }, { values: { nutritionTargets: { calories: 2000 } } },
    { values: { nutritionTargets: { calories: 0, protein: -1, carbs: 2001, fats: 1.5 } } }, { values: { nutritionTargets: 'x' } }, { values: { nutritionTargets: null } },
    { values: { nutritionTargets: { calories: 2000, protein: 150, carbs: 200, fats: 70, extra: 1 } } }, { values: { threshold: 30 }, other: 1 }, { values: { threshold: null } },
  ]],
  ['CreateProgressDto', CreateProgressDto, [
    ...mutations({ metric: 'weight', value: 80.5, unit: 'kg', measuredAt: '2026-12-01T08:00:00.000Z' }),
    ...['2026-12-01', '2026-12-01 08:00:00Z', '2026-12-01T08:00:00Z', '2026-12-01T08:00Z', '20261201T080000Z', '2026-12-01T08:00:00+08:00'].map(measuredAt => ({ metric: 'weight', value: 80, unit: 'kg', measuredAt })),
    { metric: 'weight', value: 0.05, unit: 'kg', measuredAt: '2026-12-01T08:00:00.000Z' }, { metric: 'weight', value: 1000.5, unit: 'kg', measuredAt: '2026-12-01T08:00:00.000Z' },
    { metric: 'weight', value: '80', unit: 'kg', measuredAt: '2026-12-01T08:00:00.000Z' },
  ]],
];

describe.skipIf(!process.env.DUMP_FIXTURES)('validation fixtures for the Worker', () => {
  it('writes one file per DTO', async () => {
    mkdirSync(OUT, { recursive: true });
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    for (const [name, metatype, bodies] of cases) {
      const results = [];
      for (const body of bodies) {
        try {
          const value = await pipe.transform(structuredClone(body), { type: 'body', metatype });
          results.push({ body, ok: true, value: JSON.parse(JSON.stringify(value)) });
        } catch (error) {
          if (!(error instanceof BadRequestException)) throw error;
          results.push({ body, ok: false, response: error.getResponse() });
        }
      }
      writeFileSync(new URL(`${name}.json`, OUT), JSON.stringify(results, null, 1));
    }
  });
});
