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

describe('poolSize', () => {
  it('defaults to 5 and accepts MONGO_POOL_SIZE 1–20 only', async () => {
    const { poolSize } = await import('../src/db');
    expect(poolSize({} as never)).toBe(5);
    expect(poolSize({ MONGO_POOL_SIZE: '12' } as never)).toBe(12);
    expect(poolSize({ MONGO_POOL_SIZE: '0' } as never)).toBe(5);
    expect(poolSize({ MONGO_POOL_SIZE: '50' } as never)).toBe(5);
    expect(poolSize({ MONGO_POOL_SIZE: 'x' } as never)).toBe(5);
  });
});

describe('holderName', () => {
  it('spreads requests over MONGO_SHARDS holders (default 4, 1–16); one shard keeps the original name', async () => {
    const { holderName } = await import('../src/db');
    expect(holderName({} as never, () => 0)).toBe('main');
    expect(holderName({} as never, () => 0.99)).toBe('main-3');
    expect(holderName({ MONGO_SHARDS: '8' } as never, () => 0.99)).toBe('main-7');
    expect(holderName({ MONGO_SHARDS: '1' } as never, () => 0.99)).toBe('main');
    expect(holderName({ MONGO_SHARDS: '99' } as never, () => 0.99)).toBe('main-3');
  });
});

describe('retryOnStaleConnection', () => {
  const named = (name: string) => Object.assign(new Error(name), { name });
  it('reconnects and retries once when nothing reached the server (stale cached client)', async () => {
    const { retryOnStaleConnection } = await import('../src/db');
    let calls = 0, resets = 0;
    const result = await retryOnStaleConnection(async () => { if (++calls === 1) throw named('MongoServerSelectionError'); return 'ok'; }, async () => { resets++; });
    expect([result, calls, resets]).toEqual(['ok', 2, 1]);
  });
  it('does not retry other errors (a write may already have happened)', async () => {
    const { retryOnStaleConnection } = await import('../src/db');
    let calls = 0;
    await expect(retryOnStaleConnection(async () => { calls++; throw named('MongoNetworkError'); }, async () => {})).rejects.toThrow('MongoNetworkError');
    expect(calls).toBe(1);
  });
  it('gives up after one retry', async () => {
    const { retryOnStaleConnection } = await import('../src/db');
    let calls = 0;
    await expect(retryOnStaleConnection(async () => { calls++; throw named('MongoNotConnectedError'); }, async () => {})).rejects.toThrow();
    expect(calls).toBe(2);
  });
});
