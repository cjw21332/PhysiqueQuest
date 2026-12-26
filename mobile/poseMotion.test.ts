import { describe, expect, it } from 'vitest';
import { createPoseMotion, jointSlot, livePath, POSE_END_MS, poseJoint, poseOpacity, segmentPath } from './poseMotion';

const WRIST = 15, SLOT = jointSlot(WRIST);
/** A person 300 px tall whose left wrist is at y. */
const body = (y: number, visibility = 1) => Array.from({ length: 33 }, (_, i) => i === WRIST ? { x: 100, y, visibility } : { x: 100 + (i % 2) * 60, y: 100 + i * 10, visibility: 1 });
const curl = (time: number) => 300 + 100 * Math.cos(time / 2000 * 2 * Math.PI);
const run = (path: (time: number) => number, until: number, latency: number, every = 150) => {
  const motion = createPoseMotion();
  let last = motion.update(body(path(0)), latency, latency), at = latency;
  for (let capture = every; capture + latency <= until; capture += every) { at = capture + latency; last = motion.update(body(path(capture)), at, latency); }
  return { motion, last, at };
};

describe('pose motion', () => {
  it('draws a repeated movement where the body is now, not where the late picture saw it', () => {
    let ahead = 0, held = 0;
    for (let until = 6000; until < 8000; until += 150) {
      const { last, at } = run(curl, until, 200);
      for (const age of [50, 100, 150]) { ahead += Math.abs(poseJoint(last, SLOT, age).y - curl(at + age)); held += Math.abs(curl(at - 200) - curl(at + age)); }
    }
    expect(ahead).toBeLessThan(held * 0.35);
  });
  it('leads a steady movement it has not seen before, within the range already covered', () => {
    const motion = createPoseMotion();
    motion.update(body(100), 0, 0); motion.update(body(400), 1000, 0);
    motion.update(body(300), 1150, 0);
    const next = motion.update(body(260), 1300, 0);
    expect(poseJoint(next, SLOT, 200).y).toBeLessThan(260);
    expect(poseJoint(next, SLOT, 200).y).toBeGreaterThan(200);
  });
  it('never passes the furthest point a joint has reached', () => {
    for (let until = 4000; until < 8000; until += 70) {
      const { last } = run(curl, until, 350, 250);
      for (let age = 160; age <= POSE_END_MS; age += 40) { const { y } = poseJoint(last, SLOT, age); expect(y).toBeGreaterThanOrEqual(199.9); expect(y).toBeLessThanOrEqual(400.1); }
    }
  });
  it('stays still with the body despite detector noise', () => {
    let seed = 1;
    const noise = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
    const { last } = run(() => 300 + noise(), 8000, 200);
    for (let age = 0; age <= POSE_END_MS; age += 50) expect(Math.abs(poseJoint(last, SLOT, age).y - 300)).toBeLessThan(2);
  });
  it('starts a new result from what is on screen', () => {
    const { motion, last, at } = run(curl, 5000, 200);
    const next = motion.update(body(curl(at - 50)), at + 150, 200);
    expect(poseJoint(next, SLOT, 0).y).toBeCloseTo(poseJoint(last, SLOT, 150).y, 5);
  });
  it('holds a lost joint where it was last seen and snaps to it when it returns', () => {
    const { motion, at } = run(() => 300, 3000, 200);
    const lost = motion.update(body(900, 0.1), at + 150, 200);
    expect([0, 300].map(age => poseJoint(lost, SLOT, age).y)).toEqual([300, 300]);
    expect(poseJoint(motion.update(body(500), at + 300, 200), SLOT, 0).y).toBe(500);
  });
  it('does not slide in a joint seen for the first time, or anything after a reset', () => {
    const motion = createPoseMotion();
    motion.update(body(300, 0), 0, 0);
    expect(poseJoint(motion.update(body(300), 150, 0), SLOT, 0).y).toBe(300);
    motion.reset();
    const fresh = motion.update(body(700), 300, 0);
    expect([0, 100, 400].map(age => poseJoint(fresh, SLOT, age).y)).toEqual([700, 700, 700]);
  });
  it('treats a missing or broken latency as none and caps an absurd one', () => {
    for (const latency of [undefined, NaN, Infinity, -50, 1e9]) {
      const motion = createPoseMotion();
      let last = motion.update(body(300), 0, latency);
      for (let at = 150; at < 5000; at += 150) last = motion.update(body(curl(at)), at, latency);
      expect(last.knots.flat().concat(last.offset).every(Number.isFinite)).toBe(true);
    }
  });
  it('keeps the skeleton through a short gap, then fades it out', () => {
    expect([0, 600, 675, POSE_END_MS, 5000].map(poseOpacity)).toEqual([1, 1, 0.5, 0, 0]);
  });
  it('writes paths for the bones it is given', () => {
    const pose = createPoseMotion().update(body(300), 0, 0);
    expect(segmentPath(pose, [[jointSlot(11), SLOT]], 0)).toBe('M160.0,210.0L100.0,300.0');
    expect(livePath(pose, [SLOT], 0)).toBe('L100.0 300.0');
    expect(segmentPath(null, [[0, 1]], 0) + livePath(pose, [], 0)).toBe('');
  });
});
