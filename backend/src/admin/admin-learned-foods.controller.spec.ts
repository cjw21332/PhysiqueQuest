import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ROLES_KEY } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { FOOD_DB } from '../foodscan/services/learned-foods.js';
import { AdminLearnedFoodsController } from './admin-learned-foods.controller.js';

const food = { _id: 100000000001, key: 'kare', name: 'Kare-kare', words: ['kare'], status: 'estimate', kcal: 160, protein: 10, carbs: 8, fat: 10, fiber: null, urls: [], rejectedUrls: [], version: 1, history: [] };
describe('admin learned foods', () => {
  it('is for admins only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminLearnedFoodsController)).toEqual(['admin']);
    expect(Reflect.getMetadata('__guards__', AdminLearnedFoodsController)).toEqual([JwtAuthGuard, RolesGuard]);
  });
  it('accepts whole decisions only, and says when the food changed meanwhile', async () => {
    const updateOne = vi.fn(async () => ({ matchedCount: 1 }));
    const rows = { findOne: async (filter: { _id: number }) => (filter._id === food._id ? food : null), find: async () => [], insertOne: vi.fn(), updateOne, findOneAndUpdate: vi.fn() };
    const allow = { canActivate: (context: { switchToHttp(): { getRequest(): { user?: object } } }) => { context.switchToHttp().getRequest().user = { userId: 'admin' }; return true; } };
    const module = await Test.createTestingModule({ controllers: [AdminLearnedFoodsController], providers: [{ provide: FOOD_DB, useValue: { collection: () => rows } }] }).overrideGuard(JwtAuthGuard).useValue(allow).overrideGuard(RolesGuard).useValue(allow).compile();
    const app = module.createNestApplication(); app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })); await app.init();
    const send = (id: number, body: object) => request(app.getHttpServer()).patch(`/admin/dashboard/learned-foods/${id}`).send(body).then(response => response.status);
    const values = { kcal: 155, protein: 10, carbs: 8, fat: 9, fiber: null };
    expect(await send(food._id, { action: 'approve' })).toBe(200);
    expect(await send(food._id, { action: 'correct', values })).toBe(200);
    expect(updateOne).toHaveBeenCalledWith({ _id: food._id, version: 1 }, expect.objectContaining({ $set: expect.objectContaining({ ...values, status: 'approved' }) }));
    for (const body of [{ action: 'correct', values: { ...values, kcal: -1 } }, { action: 'correct', values: { kcal: 1 } }, { action: 'explode' }, { action: 'approve', extra: 1 }]) expect(await send(food._id, body), JSON.stringify(body)).toBe(400);
    expect(await send(5, { action: 'approve' })).toBe(409);
    expect(await send(food._id, { action: 'correct' })).toBeGreaterThanOrEqual(400);
    await app.close();
  });
});
