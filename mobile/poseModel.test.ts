import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.mock('expo-secure-store', () => ({ getItemAsync: async (key: string) => store.get(key) ?? null, setItemAsync: async (key: string, value: string) => { store.set(key, value); } }));
const fresh = async () => { vi.resetModules(); return import('./poseModel'); };

describe('choosing the skeleton model', () => {
  beforeEach(() => store.clear());
  it('starts light, moves a fast phone up for the next set and remembers it', async () => {
    const first = await fresh();
    expect(await first.poseModel()).toBe('lite');
    await first.rememberPoseSpeed('lite', 20);
    expect(await (await fresh()).poseModel()).toBe('full');
  });
  it('keeps a slow phone on the light model', async () => {
    const app = await fresh();
    await app.rememberPoseSpeed('lite', 125);
    expect(await app.poseModel()).toBe('lite');
  });
  it('drops back for good when the full model proves too slow', async () => {
    const app = await fresh();
    await app.rememberPoseSpeed('lite', 20);
    await app.rememberPoseSpeed('full', 90);
    expect(await app.poseModel()).toBe('lite');
    await app.rememberPoseSpeed('lite', 20);
    expect(await (await fresh()).poseModel()).toBe('lite');
  });
});
