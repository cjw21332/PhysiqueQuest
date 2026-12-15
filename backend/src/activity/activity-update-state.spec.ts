import { lifecycleModel } from '../../test/lifecycle-model.fixture.js';
import { describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import { ActivityService } from './activity.service.js';

const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';

/** One stored activity doc; writes land in `stored` the way MongoDB would apply them. */
function fixture() {
  const questChain = { version: 3, step: 2, completed: ['a', 'b'] };
  const rankerQuest = { week: '2026-W50', points: 120 };
  const stored: any = { userId: new Types.ObjectId(OWNER), state: { timezone: 'UTC', questChain, rankerQuest } };
  const setPath = (target: any, path: string, value: unknown) => {
    const keys = path.split('.');
    const last = keys.pop()!;
    for (const key of keys) target = target[key] ??= {};
    target[last] = value;
  };
  const findOneAndUpdate = vi.fn(async () => {
    const doc: any = { state: structuredClone(stored.state) };
    doc.save = async () => { stored.state = structuredClone(doc.state); return doc; };
    return doc;
  });
  const updateOne = vi.fn(async (_filter: unknown, update: any) => {
    for (const [path, value] of Object.entries(update.$set ?? {})) setPath(stored, path, structuredClone(value));
    return { matchedCount: 1 };
  });
  const service = new ActivityService(lifecycleModel({ findOneAndUpdate, updateOne } as never), {} as never, {} as never, {} as never, {} as never);
  const get = vi.spyOn(service, 'get').mockResolvedValue('summary' as never);
  return { service, stored, questChain, rankerQuest, get };
}

describe('PUT /activity/state', () => {
  it('changes only the timezone and keeps questChain and rankerQuest', async () => {
    const { service, stored, questChain, rankerQuest, get } = fixture();
    const result = await service.update(OWNER, { state: { timezone: 'Asia/Singapore' } } as never);
    expect(stored.state.timezone).toBe('Asia/Singapore');
    expect(stored.state.questChain).toEqual(questChain);
    expect(stored.state.rankerQuest).toEqual(rankerQuest);
    expect(result).toBe('summary');
    expect(get).toHaveBeenCalledExactlyOnceWith(OWNER);
  });

  it('still rejects an unsupported timezone without writing', async () => {
    const { service, stored } = fixture();
    await expect(service.update(OWNER, { state: { timezone: 'Mars/Olympus' } } as never)).rejects.toThrow('Timezone is not supported');
    expect(stored.state.timezone).toBe('UTC');
  });
});
