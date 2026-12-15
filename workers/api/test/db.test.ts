import { describe, expect, it } from 'vitest';
import { ObjectId } from 'bson';
import { remoteDb, type HolderRpc } from '../src/db';

describe('remoteDb (Worker side of the Durable Object connection holder)', () => {
  it('sends filters as EJSON and revives ObjectIds and Dates in results', async () => {
    const calls: unknown[][] = [];
    const id = new ObjectId();
    const when = new Date('2026-12-15T00:00:00Z');
    const holder: HolderRpc = {
      async fenced() { throw new Error('unused'); },
      async op(...args) {
        calls.push(args);
        return JSON.stringify({ _id: { $oid: id.toHexString() }, at: { $date: when.toISOString() } });
      },
    };
    const doc = await remoteDb(holder).collection('users').findOne({ _id: id });
    expect(calls[0][0]).toBe('users');
    expect(calls[0][1]).toBe('findOne');
    expect(JSON.parse(calls[0][2] as string)).toEqual([{ _id: { $oid: id.toHexString() } }]);
    expect(doc?._id).toBeInstanceOf(ObjectId);
    expect(String(doc?._id)).toBe(id.toHexString());
    expect(doc?.at).toEqual(when);
  });

  it('returns numbers as plain JS numbers, so sessionVersion === 3 comparisons hold', async () => {
    const holder: HolderRpc = { async fenced() { throw new Error('unused'); }, async op() { return JSON.stringify({ sessionVersion: { $numberInt: '3' }, score: { $numberDouble: '1.5' } }); } };
    const doc = await remoteDb(holder).collection('users').findOne({});
    expect(doc?.sessionVersion).toBe(3);
    expect(doc?.score).toBe(1.5);
  });
});
