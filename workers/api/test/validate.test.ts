// Every fixture was produced by Nest's real ValidationPipe over the real DTO (backend/scripts/validation-fixtures.spec.ts).
import { describe, expect, it } from 'vitest';
import { HttpError } from '../src/auth/http';
import { parseIntPipe, validate, type Schema } from '../src/http/validate';
import { CreateProfile, CreateProgress, ProfilePhoto, UpdateProfile, UpdateSettings } from '../src/schemas/stage2a';
import createProfile from './fixtures/validation/CreateProfileDto.json';
import updateProfile from './fixtures/validation/UpdateProfileDto.json';
import profilePhoto from './fixtures/validation/ProfilePhotoDto.json';
import updateSettings from './fixtures/validation/UpdateSettingsDto.json';
import createProgress from './fixtures/validation/CreateProgressDto.json';
import { DietaryPlan, Meal, MealFromScan, Water } from '../src/schemas/nutrition';
import mealFromScan from './fixtures/validation/MealFromScanDto.json';
import meal from './fixtures/validation/MealDto.json';
import water from './fixtures/validation/WaterDto.json';
import dietaryPlan from './fixtures/validation/DietaryPlanDto.json';
import * as W from '../src/schemas/workouts';
import fxCreateWorkout from './fixtures/validation/CreateWorkoutDto.json';
import fxPauseWorkout from './fixtures/validation/PauseWorkoutDto.json';
import fxSaveSet from './fixtures/validation/SaveSetDto.json';
import fxUpdateRoutine from './fixtures/validation/UpdateRoutineDto.json';
import fxCancelWorkout from './fixtures/validation/CancelWorkoutDto.json';
import fxApplyRecording from './fixtures/validation/ApplyRecordingDto.json';
import fxCompleteWorkout from './fixtures/validation/CompleteWorkoutDto.json';
import fxRecordedWorkout from './fixtures/validation/RecordedWorkoutDto.json';

type Fixture = { body: unknown; ok: boolean; value?: unknown; response?: unknown };
function outcome(schema: Schema, body: unknown) {
  try { return { ok: true, value: JSON.parse(JSON.stringify(validate(schema, structuredClone(body)))) }; }
  catch (error) { if (error instanceof HttpError) return { ok: false, response: error.body }; throw error; }
}

describe.each([
  ['CreateProfileDto', CreateProfile, createProfile],
  ['UpdateProfileDto', UpdateProfile, updateProfile],
  ['ProfilePhotoDto', ProfilePhoto, profilePhoto],
  ['UpdateSettingsDto', UpdateSettings, updateSettings],
  ['CreateProgressDto', CreateProgress, createProgress],
  ['MealDto', Meal, meal],
  ['MealFromScanDto', MealFromScan, mealFromScan],
  ['WaterDto', Water, water],
  ['DietaryPlanDto', DietaryPlan, dietaryPlan],
  ['CreateWorkoutDto', W.CreateWorkout, fxCreateWorkout],
  ['PauseWorkoutDto', W.PauseWorkout, fxPauseWorkout],
  ['SaveSetDto', W.SaveSet, fxSaveSet],
  ['UpdateRoutineDto', W.UpdateRoutine, fxUpdateRoutine],
  ['CancelWorkoutDto', W.CancelWorkout, fxCancelWorkout],
  ['ApplyRecordingDto', W.ApplyRecording, fxApplyRecording],
  ['CompleteWorkoutDto', W.CompleteWorkout, fxCompleteWorkout],
  ['RecordedWorkoutDto', W.RecordedWorkout, fxRecordedWorkout],
] as Array<[string, Schema, Fixture[]]>)('%s matches Nest for every fixture body', (_name, schema, fixtures) => {
  it.each(fixtures.map((f, i) => [i, f] as const))('case %i', (_i, fixture) => {
    expect(outcome(schema, fixture.body)).toEqual(fixture.ok ? { ok: true, value: fixture.value } : { ok: false, response: fixture.response });
  });
});

it('MealFromScan keeps the DTO’s key order, which the save hash depends on', () => {
  for (const fixture of mealFromScan as Fixture[]) if (fixture.ok) expect(JSON.stringify(validate(MealFromScan, structuredClone(fixture.body)))).toBe(JSON.stringify(fixture.value));
});

describe('parseIntPipe', () => {
  it('uses the default when absent and rejects non-integers with Nest’s message', () => {
    expect(parseIntPipe(undefined, 90)).toBe(90);
    expect(parseIntPipe('365', 90)).toBe(365);
    expect(() => parseIntPipe('abc', 90)).toThrow(HttpError);
    expect(() => parseIntPipe('1.5', 90)).toThrow('Validation failed (numeric string is expected)');
  });
});
