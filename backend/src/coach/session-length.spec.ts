import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EXERCISES_BY_DURATION } from './coach-planner.js';
import { UpdateProfileDto } from '../profile/dto/profile.dto.js';

describe('session length and rest preference', () => {
  it('60+ min plans more exercises per workout than 60 min', () => {
    expect(EXERCISES_BY_DURATION['60+ min']).toBe(10);
    expect(EXERCISES_BY_DURATION['60+ min']).toBeGreaterThan(EXERCISES_BY_DURATION['60 min']);
  });
  it('accepts the rest choices on the profile and rejects anything else', async () => {
    const errors = async (restSeconds: unknown) => (await validate(plainToInstance(UpdateProfileDto, { restSeconds }))).map(error => error.property);
    for (const ok of [0, 90, 120, 180]) expect(await errors(ok)).toEqual([]);
    expect(await errors(45)).toEqual(['restSeconds']);
    expect(await errors('120')).toEqual(['restSeconds']);
  });
});
