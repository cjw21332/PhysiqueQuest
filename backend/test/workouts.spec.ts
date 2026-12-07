import { lifecycleModel } from './lifecycle-model.fixture.js';
import { NotFoundException } from '@nestjs/common';
import { Types, type Model } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { WorkoutsService } from '../src/workouts/workouts.service.js';
import type { WorkoutSession } from '../src/workouts/schemas/workout-session.schema.js';
const atomicModel = (doc: any) => ({
  findOne: vi.fn().mockReturnValue({ exec: async () => doc }),
  findOneAndUpdate: vi.fn(async (_filter, update) => { Object.assign(doc, update.$set); doc.revision = (doc.revision ?? 0) + (update.$inc?.revision ?? 0); return doc; }),
}) as unknown as Model<WorkoutSession>;

describe('workout persistence', () => {
  it('retains the entered unit and rejects inconsistent converted weights', async () => {
    const doc: any = { _id: new Types.ObjectId(), status: 'active', revision: 0, exercises: [{ exerciseId: 'press', sets: 1 }], sets: [] };
    const service = new WorkoutsService(lifecycleModel(atomicModel(doc)));
    const result = { setId: 'press:0', exerciseId: 'press', setIndex: 0, reps: 8, loadKg: 10 / 2.2046226218, loadValue: 10, loadUnit: 'lbs' as const, status: 'completed' as const, source: 'manual' as const };
    await expect(service.saveSet('507f1f77bcf86cd799439011', String(doc._id), { expectedRevision: 0, result: { ...result, loadKg: 10 } })).rejects.toThrow('Weight and unit');
    await service.saveSet('507f1f77bcf86cd799439011', String(doc._id), { expectedRevision: 0, result });
    expect(doc.sets[0]).toMatchObject({ loadValue: 10, loadUnit: 'lbs', loadKg: result.loadKg });
  });
  it('keeps effort on working sets, drops it from warm-ups, and validates half steps', async () => {
    const doc: any = { _id: new Types.ObjectId(), status: 'active', revision: 0, exercises: [{ exerciseId: 'press', sets: 2 }], sets: [] };
    const service = new WorkoutsService(lifecycleModel(atomicModel(doc)));
    const base = { exerciseId: 'press', reps: 8, status: 'completed' as const, source: 'manual' as const };
    await service.saveSet('507f1f77bcf86cd799439011', String(doc._id), { expectedRevision: 0, result: { ...base, setId: 'press:0', setIndex: 0, rpe: 8.5 } });
    await service.saveSet('507f1f77bcf86cd799439011', String(doc._id), { expectedRevision: 1, result: { ...base, setId: 'press:1', setIndex: 1, setType: 'warmup', rpe: 6 } });
    expect(doc.sets.find((set: any) => set.setId === 'press:0').rpe).toBe(8.5);
    expect(doc.sets.find((set: any) => set.setId === 'press:1')).not.toHaveProperty('rpe');
    const { plainToInstance } = await import('class-transformer');
    const { validate } = await import('class-validator');
    const { SetResultDto } = await import('../src/workouts/dto/workout.dto.js');
    const errors = async (rpe: unknown) => (await validate(plainToInstance(SetResultDto, { ...base, setId: 'press:0', setIndex: 0, rpe }))).length;
    expect(await errors(7.5)).toBe(0);
    expect(await errors(7.3)).toBeGreaterThan(0);
    expect(await errors(11)).toBeGreaterThan(0);
  });

  it('creates an authenticated owner session and reloads it', async () => {
    const saved = { _id: new Types.ObjectId(), userId: new Types.ObjectId('507f1f77bcf86cd799439011'), exerciseIds: ['press'], status: 'active', startedAt: new Date('2026-10-04T10:00:00Z') };
    const create = vi.fn().mockResolvedValue(saved);
    const find = vi.fn().mockReturnValue({ sort: () => ({ limit: async () => [saved] }) });
    const service = new WorkoutsService(lifecycleModel({ create, find } as unknown as Model<WorkoutSession>, true));
    await service.create('507f1f77bcf86cd799439011', { exerciseIds: ['press'], startedAt: '2026-10-04T10:00:00.000Z' });
    expect(create.mock.calls[0]?.[0].userId).toEqual(saved.userId);
    expect((await service.list('507f1f77bcf86cd799439011')).map(item => item._id)).toEqual([saved._id]);
  });
  it('scopes pause/resume to the owner and persists elapsed pause time', async () => {
    const doc: any = { _id: new Types.ObjectId(), userId: new Types.ObjectId('507f1f77bcf86cd799439011'), status: 'active', pausedAt: null, pausedSeconds: 0, save: vi.fn(async function (this: any) { return this; }) };
    const findOne = vi.fn().mockReturnValue({ exec: async () => doc });
    const service = new WorkoutsService(lifecycleModel({ ...atomicModel(doc), findOne } as unknown as Model<WorkoutSession>));
    const id = String(doc._id);
    await service.setPaused('507f1f77bcf86cd799439011', id, { paused: true, occurredAt: '2026-10-04T10:01:00Z' });
    await service.setPaused('507f1f77bcf86cd799439011', id, { paused: false, occurredAt: '2026-10-04T10:02:30Z' });
    expect(doc.pausedSeconds).toBe(90);
    expect(findOne.mock.calls[0]?.[0].userId).toEqual(doc.userId);
  });

  it('stores completed report data and derives duration from server timestamps', async () => {
    const doc: any = { _id: new Types.ObjectId(), userId: new Types.ObjectId('507f1f77bcf86cd799439011'), startedAt: new Date('2026-10-04T10:00:00Z'), status: 'active', pausedSeconds: 120, save: vi.fn(async function (this: any) { return this; }) };
    const service = new WorkoutsService(lifecycleModel(atomicModel(doc)));
    const result = await service.complete('507f1f77bcf86cd799439011', String(doc._id), { endedAt: '2026-10-04T10:10:00Z', durationSeconds: 1, exerciseResults: [{ exerciseId: 'press', reps: 8, loadKg: 20 }] });
    expect(result.durationSeconds).toBe(480);
    expect(result.status).toBe('completed');
    expect(result.exerciseResults).toEqual([{ exerciseId: 'press', reps: 8, loadKg: 20 }]);
    expect(doc.save).not.toHaveBeenCalled();
  });

  it('returns not found across users and makes completion replay safe', async () => {
    const findOne = vi.fn().mockReturnValue({ exec: async () => null });
    const service = new WorkoutsService(lifecycleModel({ findOne } as unknown as Model<WorkoutSession>));
    await expect(service.setPaused('507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012', { paused: true, occurredAt: '2026-10-04T10:01:00Z' })).rejects.toBeInstanceOf(NotFoundException);
    const completed: any = { userId: new Types.ObjectId('507f1f77bcf86cd799439011'), status: 'completed', durationSeconds: 600 };
    const completedService = new WorkoutsService(lifecycleModel({ findOne: vi.fn().mockReturnValue({ exec: async () => completed }) } as unknown as Model<WorkoutSession>));
    await expect(completedService.complete('507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012', { endedAt: '2026-10-04T10:10:00Z', durationSeconds: 600, exerciseResults: [] })).resolves.toBe(completed);
  });

  it('avoids database writes when pause or resume is already in that state', async () => {
    const doc: any = { startedAt: new Date('2026-10-04T10:00:00Z'), status: 'active', pausedAt: undefined, pausedSeconds: 0, save: vi.fn() };
    const service = new WorkoutsService(lifecycleModel(atomicModel(doc)));
    const id = '507f1f77bcf86cd799439012';
    await service.setPaused('507f1f77bcf86cd799439011', id, { paused: false, occurredAt: '2026-10-04T10:01:00Z' });
    doc.pausedAt = new Date('2026-10-04T10:01:00Z');
    await service.setPaused('507f1f77bcf86cd799439011', id, { paused: true, occurredAt: '2026-10-04T10:02:00Z' });
    expect(doc.save).not.toHaveBeenCalled();
    expect(doc.pausedAt.toISOString()).toBe('2026-10-04T10:01:00.000Z');
  });

  it.each([undefined, new Date('2026-10-04T10:08:00Z')])('excludes review time using the original finish timestamp (pausedAt: %s)', async pausedAt => {
    const doc: any = { startedAt: new Date('2026-10-04T10:00:00Z'), status: 'active', pausedAt, pausedSeconds: 60, save: vi.fn(async function (this: any) { return this; }) };
    const service = new WorkoutsService(lifecycleModel(atomicModel(doc)));
    const result = await service.complete('507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012', { endedAt: '2026-10-04T10:10:00Z', durationSeconds: 0, exerciseResults: [{ exerciseId: 'camera-squat', reps: 12 }] });
    expect(result.durationSeconds).toBe(pausedAt ? 420 : 540);
    expect(result.endedAt).toEqual(new Date('2026-10-04T10:10:00Z'));
    expect(doc.save).not.toHaveBeenCalled();
  });
});
