import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProfileDto, UpdateProfileDto } from './dto/profile.dto.js';

const base = { name: 'Test', age: '25', height: '170', heightUnit: 'cm', weight: '70', weightUnit: 'kg', gender: 'Other', activity: 'Moderate', goal: 'Strength', seriousness: 'Consistent', equipment: ['Dumbbells'], days: ['Monday'], duration: '30 min', conditions: [] };
const errors = async (cls: new () => object, body: object) => (await validate(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true })).map(error => error.property);

describe('emergency contact is optional', () => {
  it('creates a profile without a contact', async () => {
    expect(await errors(CreateProfileDto, base)).toEqual([]);
  });
  it('still validates a contact when one is given', async () => {
    expect(await errors(CreateProfileDto, { ...base, contactName: 'Friend', contactPhone: '09123456789' })).toEqual([]);
    expect(await errors(CreateProfileDto, { ...base, contactName: 'Friend', contactPhone: '1' })).toContain('contactPhone');
  });
  it('lets a user clear the contact later', async () => {
    expect(await errors(UpdateProfileDto, { contactName: null, contactPhone: null })).toEqual([]);
  });
});
