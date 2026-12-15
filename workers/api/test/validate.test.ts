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
import { DietaryPlan, Meal, Water } from '../src/schemas/nutrition';
import meal from './fixtures/validation/MealDto.json';
import water from './fixtures/validation/WaterDto.json';
import dietaryPlan from './fixtures/validation/DietaryPlanDto.json';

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
  ['WaterDto', Water, water],
  ['DietaryPlanDto', DietaryPlan, dietaryPlan],
] as Array<[string, Schema, Fixture[]]>)('%s matches Nest for every fixture body', (_name, schema, fixtures) => {
  it.each(fixtures.map((f, i) => [i, f] as const))('case %i', (_i, fixture) => {
    expect(outcome(schema, fixture.body)).toEqual(fixture.ok ? { ok: true, value: fixture.value } : { ok: false, response: fixture.response });
  });
});

describe('parseIntPipe', () => {
  it('uses the default when absent and rejects non-integers with Nest’s message', () => {
    expect(parseIntPipe(undefined, 90)).toBe(90);
    expect(parseIntPipe('365', 90)).toBe(365);
    expect(() => parseIntPipe('abc', 90)).toThrow(HttpError);
    expect(() => parseIntPipe('1.5', 90)).toThrow('Validation failed (numeric string is expected)');
  });
});
