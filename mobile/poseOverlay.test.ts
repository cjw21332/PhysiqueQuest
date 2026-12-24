import { describe, expect, it } from 'vitest';
import { createPoseOverlay, POSE_HOLD_MS } from './poseOverlay';

describe('pose overlay dropout', () => {
  it('holds a dropped frame and clears after the hold', () => {
    const overlay = createPoseOverlay();
    const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
    overlay.update(points, 100);
    overlay.update([], 150);
    expect(overlay.read(150).points).toHaveLength(33);
    expect(overlay.read(150).opacity).toBeGreaterThan(0);
    expect(overlay.read(100 + POSE_HOLD_MS)).toEqual({ points: [], opacity: 0 });
  });
});
