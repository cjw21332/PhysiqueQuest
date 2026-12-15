// The holder closes its MongoDB client after a quiet spell so the Durable Object can hibernate: on the Free plan an
// object with an open connection is billed for every second it stays in memory.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { idleCloser } from '../src/idle';

afterEach(() => vi.useRealTimers());

describe('idleCloser', () => {
  it('closes once, idleMs after the last call finishes', async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    const idle = idleCloser(30_000, close);
    await idle.run(async () => 1);
    await idle.run(async () => 2);
    vi.advanceTimersByTime(29_999);
    expect(close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(close).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60_000);
    expect(close).toHaveBeenCalledOnce();
  });

  it('never closes while a call or a tracked background write is still running', async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    const idle = idleCloser(1_000, close);
    let finish!: () => void;
    const capture = new Promise<void>(resolve => { finish = resolve; });
    await idle.run(async () => { idle.track(capture); });
    vi.advanceTimersByTime(10_000);
    expect(close).not.toHaveBeenCalled();
    finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(close).toHaveBeenCalledOnce();
  });

  it('a call during the quiet spell restarts it; errors still count as finished', async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    const idle = idleCloser(1_000, close);
    await idle.run(async () => 1);
    vi.advanceTimersByTime(900);
    await expect(idle.run(async () => { throw new Error('x'); })).rejects.toThrow('x');
    vi.advanceTimersByTime(900);
    expect(close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(close).toHaveBeenCalledOnce();
  });
});
