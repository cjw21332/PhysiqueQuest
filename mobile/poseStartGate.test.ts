import { describe, expect, it } from 'vitest';
import { bodyInView, createPoseStartGate, framingHint, frameStatus, requiredLandmarks, trackingView } from './poseStartGate';

describe('framing guidance', () => {
  const points = () => Array.from({ length: 33 }, (_, i) => ({ x: 0.5, y: i < 23 ? 0.2 : i < 25 ? .45 : i < 27 ? .65 : .85, visibility: 1 }));
  it('uses family-specific landmarks without requiring the nose', () => {
    expect(requiredLandmarks('curl')).toContain(15);
    expect(requiredLandmarks('squat')).toContain(27);
    expect(requiredLandmarks('horizontal_push')).toContain(15);
    expect(requiredLandmarks('horizontal_push')).not.toContain(27);
    for (const family of ['curl', 'squat', 'horizontal_push']) expect(requiredLandmarks(family)).not.toContain(0);
  });
  it('keeps a squat countable with the feet cut off, but not a one-sided or empty view', () => {
    const cut = points().map((p, i) => (i >= 27 ? { ...p, y: 1.1, visibility: 0.1 } : p));
    expect(frameStatus('squat', cut)).not.toBe('OK');
    expect(bodyInView('squat', cut)).toBe(true);
    expect(bodyInView('squat', cut, 'per_side')).toBe(false);
    expect(bodyInView('squat', cut.map(p => ({ ...p, visibility: 0.1 })))).toBe(false);
  });
  it('reports visible, far, cropped, and missing poses', () => {
    const p = points();
    expect(frameStatus('squat', p)).toBe('OK');
    const far = p.map(point => ({ ...point, y: 0.5 + (point.y - 0.5) * 0.1 }));
    expect(frameStatus('squat', far)).toBe('TOO_FAR');
    const cropped = points(); cropped[27].x = 0; cropped[28].x = 0;
    expect(frameStatus('squat', cropped)).toBe('TOO_CLOSE');
    const missing = points(); missing[27].visibility = 0; missing[28].visibility = 0;
    expect(frameStatus('squat', missing)).toBe('NOT_VISIBLE');
  });
  it('tracks a row from the shoulders and elbows alone, without legs, hips or hands', () => {
    const close = points().map((p, i) => (i >= 15 ? { ...p, y: 1.2, visibility: 0.05 } : i >= 13 ? { ...p, y: .6 } : p));
    expect(trackingView('horizontal_pull', close)).toBe('OK');
    expect(trackingView('horizontal_pull', close, 'per_side')).not.toBe('OK');
    expect(trackingView('squat', close)).not.toBe('OK');
    expect(trackingView('horizontal_pull', close.map(p => ({ ...p, visibility: 0.1 })))).toBe('NOT_VISIBLE');
    expect(trackingView('horizontal_pull', close.map(p => ({ ...p, y: .5 + (p.y - .5) * .1 })))).toBe('TOO_FAR');
  });
  it('asks only for the body parts the exercise uses', () => {
    expect(framingHint('horizontal_pull', 'NOT_VISIBLE')).toBe('Keep your shoulders and elbows in view');
    expect(framingHint('squat', 'NOT_VISIBLE')).toMatch(/shoulders and feet/);
  });
  it('allows a bench press with legs and the far arm hidden', () => {
    const p = points();
    p.forEach(point => { point.visibility = 0; });
    for (const [index, y] of [[11, .35], [13, .5], [15, .65]]) p[index] = { x: .5, y, visibility: 1 };
    expect(frameStatus('horizontal_push', p)).toBe('OK');
  });
});

describe('pose start gate', () => {
  it('counts only after three seconds of visible body frames', () => {
    const gate = createPoseStartGate();
    expect(gate.update(0, true).countdown).toBe(3);
    for (let t = 100; t < 3000; t += 100) expect(gate.update(t, true).active).toBe(false);
    expect(gate.update(3000, true)).toEqual({ active: true, countdown: null });
  });
  it('does not count a brief detection gap as visible time and resets after a long gap', () => {
    const gate = createPoseStartGate();
    for (let t = 0; t <= 1000; t += 100) gate.update(t, true);
    gate.update(1100, false);
    expect(gate.update(1500, true).countdown).toBe(2);
    expect(gate.update(2400, true).countdown).toBe(2);
    expect(gate.update(4500, true).countdown).toBe(3);
  });
  it('keeps showing the same number through a bad frame', () => {
    const gate = createPoseStartGate();
    for (let t = 0; t <= 1500; t += 100) gate.update(t, true);
    expect(gate.update(1600, false).countdown).toBe(2);
    expect(gate.update(1700, true).countdown).toBe(2);
  });
  it('tolerates a brief lost frame, and resumes a running set without a new countdown', () => {
    const gate = createPoseStartGate();
    for (let t = 0; t <= 3000; t += 100) gate.update(t, true);
    expect(gate.update(3100, false).active).toBe(true);
    expect(gate.update(3200, true).active).toBe(true);
    expect(gate.update(4000, false).active).toBe(true);
    expect(gate.update(6301, false).active).toBe(false);
    expect(gate.update(6400, true)).toEqual({ active: false, countdown: null });
    for (let t = 6500; t <= 7000; t += 100) expect(gate.update(t, true).active).toBe(false);
    expect(gate.update(7100, true)).toEqual({ active: true, countdown: null });
    gate.reset();
    expect(gate.update(7200, true).countdown).toBe(3);
  });
  it('keeps the gate active through a two-second loss and resets after four seconds', () => {
    const gate = createPoseStartGate();
    for (let t = 0; t <= 3000; t += 100) gate.update(t, true);
    expect(gate.update(5000, false).active).toBe(true);
    expect(gate.update(5000, true)).toEqual({ active: true, countdown: null });
    expect(gate.update(9001, false).active).toBe(false);
    expect(gate.update(9100, true)).toEqual({ active: false, countdown: null });
  });
});

describe('upper-body exercises', () => {
  it('start with only the shoulders and elbows in the picture', () => {
    const p = Array.from({ length: 33 }, () => ({ x: .5, y: 1.3, visibility: .05 }));
    for (const [i, x, y] of [[11, .62, .4], [12, .38, .4], [13, .7, .6], [14, .3, .6]] as const) p[i] = { x, y, visibility: .9 };
    for (const pattern of ['lateral_raise', 'front_raise', 'pullover', 'horizontal_push', 'horizontal_pull', 'vertical_push', 'vertical_pull', 'chest_fly', 'reverse_fly', 'dip']) expect(trackingView(pattern, p), pattern).toBe('OK');
    for (const pattern of ['squat', 'lunge', 'leg_curl']) expect(trackingView(pattern, p), pattern).not.toBe('OK');
    expect(framingHint('lateral_raise', 'NOT_VISIBLE')).toBe('Keep your shoulders and elbows in view');
  });
});
