import { describe, expect, it } from 'vitest';
import { createLiftTrace } from './liftTrace';

const pose = (y: number, extra: Record<number, object> = {}) => Array.from({ length: 33 }, (_, i) => ({ x: [12, 14, 16, 24].includes(i) ? 120 : 100, y: [15, 16].includes(i) ? y : [23, 24].includes(i) ? 300 : 200, visibility: 1, ...extra[i] }));

describe('lift trace', () => {
  it('draws the hands through one rep and starts fresh on the next', () => {
    const trace = createLiftTrace('curl');
    for (const y of [300, 280, 260]) trace.update(pose(y), 'working', false);
    expect(trace.update(pose(300), 'start', true).path.match(/L/g)).toHaveLength(3);
    expect(trace.update(pose(300), 'start', false).path.match(/L/g)).toHaveLength(3);
    const next = trace.update(pose(285), 'working', false);
    expect(next.path.match(/L/g)).toHaveLength(1);
    expect(next.crane).toBe('M110.0 245.0V340.0');
  });
  it('reads the torso and hides what it cannot see', () => {
    expect(createLiftTrace('squat').update(pose(300), 'start', false)).toMatchObject({ torsoAngle: 90 });
    const hidden = { visibility: 0 };
    expect(createLiftTrace('squat').update(pose(300, { 11: hidden, 12: hidden, 23: hidden, 24: hidden }), 'start', false)).toEqual({ path: '', crane: '', torso: '', torsoAngle: null });
  });
  it('draws no weight path for exercises without one, and never a jump', () => {
    const crunch = createLiftTrace('crunch');
    crunch.update(pose(300), 'working', false);
    expect(crunch.update(pose(280), 'working', false).path).toBe('');
    const curl = createLiftTrace('curl');
    curl.update(pose(300), 'working', false);
    expect(curl.update(pose(100), 'working', false).path).toBe('');
  });
});
