import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CreateAlertDto } from './dto/create-alert.dto.js';

describe('safety alert input', () => {
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const read = (body: object) => pipe.transform({ idempotencyKey: 'alarm-0123456789', eventType: 'inactivity', ...body }, { type: 'body', metatype: CreateAlertDto }) as Promise<CreateAlertDto>;
  it('accepts an alarm from a workout begun on the phone, without its local id', async () => {
    expect((await read({ workoutSessionId: 'local-3f0c2b1e', phoneText: 'sent' })).workoutSessionId).toBeUndefined();
    expect((await read({ workoutSessionId: 'a'.repeat(24) })).workoutSessionId).toBe('a'.repeat(24));
    await expect(read({ workoutSessionId: 'other' })).rejects.toThrow();
  });
});
