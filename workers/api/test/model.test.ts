// Mongoose behaviour the clients can see (spec §0 "Mongoose implicit behaviour"), reproduced for raw-driver writes and reads.
import { describe, expect, it } from 'vitest';
import { ObjectId } from 'bson';
import { defineModel } from '../src/model';

const now = new Date('2026-12-15T10:00:00.000Z');
const nutrition = defineModel({
  defaults: { meals: () => [], water: () => [], scanSaveReceipts: () => [], consumedScanEvidence: () => [], dietaryPlan: () => null, previousCalorieTarget: () => null },
  subdocDefaults: { calories: null, detail: '', time: '', source: 'Manual', edited: false, protein: null, carbs: null, fat: null },
  subdocPath: 'meals',
});
const settings = defineModel({ defaults: { values: () => ({}) } });

describe('defineModel', () => {
  it('newDoc writes __v 0, both timestamps and schema defaults', () => {
    const doc = settings.newDoc({ userId: new ObjectId() }, now);
    expect(doc).toMatchObject({ values: {}, __v: 0, createdAt: now, updatedAt: now });
    expect(doc._id).toBeInstanceOf(ObjectId);
  });

  it('newDoc stores undefined inside a mixed value as null, and strips it at the top level', () => {
    const doc = defineModel({ defaults: {}, mixed: ['sets'] }).newDoc({ sets: [{ setId: 'a', rpe: undefined }], note: undefined }, now);
    expect(doc.sets).toEqual([{ setId: 'a', rpe: null }]);
    expect('note' in doc).toBe(false);
  });

  it('findOneAndUpdate upsert adds updatedAt, and on insert __v, createdAt and defaults not already being set', () => {
    expect(settings.upsert({ $set: { 'values.threshold': 45 } }, 'findOneAndUpdate', now)).toEqual({
      $set: { 'values.threshold': 45, updatedAt: now },
      $setOnInsert: { __v: 0, createdAt: now },
    });
    expect(nutrition.upsert({ $push: { meals: { id: 'm' } } }, 'findOneAndUpdate', now).$setOnInsert)
      .toEqual({ __v: 0, createdAt: now, water: [], scanSaveReceipts: [], consumedScanEvidence: [], dietaryPlan: null, previousCalorieTarget: null });
  });

  it('updateOne upsert has no __v', () => {
    expect(settings.upsert({ $set: { 'values.threshold': 45 } }, 'updateOne', now).$setOnInsert).toEqual({ createdAt: now });
  });

  it('a plain update (no upsert) only adds updatedAt', () => {
    expect(settings.update({ $set: { photo: '' } }, now)).toEqual({ $set: { photo: '', updatedAt: now } });
  });

  it('pipeline update only appends an updatedAt stage', () => {
    expect(nutrition.pipeline([{ $set: { water: [] } }], now)).toEqual([{ $set: { water: [] } }, { $set: { updatedAt: now } }]);
  });

  it('$push of a typed subdoc applies its defaults and strips undefined', () => {
    expect(nutrition.subdoc({ id: 'm1', name: 'Rice', meal: 'Lunch', date: '2026-12-15', brand: undefined }))
      .toEqual({ id: 'm1', name: 'Rice', meal: 'Lunch', date: '2026-12-15', calories: null, detail: '', time: '', source: 'Manual', edited: false, protein: null, carbs: null, fat: null });
  });

  it('toJSON: ObjectIds hex, Dates ISO, keeps __v, drops empty objects (minimize)', () => {
    const id = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
    expect(settings.toJSON({ _id: id, userId: id, values: {}, nested: { a: {} }, createdAt: now, __v: 0 }, { hydrated: true }))
      .toEqual({ _id: String(id), userId: String(id), createdAt: '2026-12-15T10:00:00.000Z', __v: 0 });
  });

  it('toJSON hydrated fills missing defaults; lean leaves them missing', () => {
    const doc = { _id: new ObjectId(), meals: [], water: [] };
    expect(nutrition.toJSON(doc, { hydrated: true })).toMatchObject({ scanSaveReceipts: [], consumedScanEvidence: [], dietaryPlan: null, previousCalorieTarget: null });
    expect('scanSaveReceipts' in nutrition.toJSON(doc, { hydrated: false })).toBe(false);
  });

  it('lean toJSON (res.json of a .lean() result) keeps empty objects — no minimize', () => {
    expect(settings.toJSON({ values: {}, createdAt: now }, { hydrated: false })).toEqual({ values: {}, createdAt: '2026-12-15T10:00:00.000Z' });
  });

  it('hydrated toJSON fills missing subdoc defaults in each array element, keeping explicit values', () => {
    const out = nutrition.toJSON({ meals: [{ id: 'm', name: 'Rice', meal: 'Lunch', date: '2026-12-15', calories: 200, source: 'Scanned' }] }, { hydrated: true });
    expect((out.meals as unknown[])[0]).toEqual({ id: 'm', name: 'Rice', meal: 'Lunch', date: '2026-12-15', calories: 200, source: 'Scanned', detail: '', time: '', edited: false, protein: null, carbs: null, fat: null });
  });
});
