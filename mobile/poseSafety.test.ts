import { describe, expect, it } from 'vitest';
import { createPoseSafety } from './poseSafety';
const pose = () => Array.from({ length: 33 }, (_, i) => ({ x: .3 + i * .005, y: .1 + i * .02, visibility: 1 }));
describe('pose inactivity monitoring', () => {
  it('starts a countdown after 30 seconds and sounds after another 30', () => {
    const safety = createPoseSafety(), p = pose(); safety.start(0);
    for (let t = 0; t <= 30000; t += 1000) { safety.observe(p, t); safety.tick(t); }
    expect(safety.tick(30000)).toMatchObject({ phase: 'countdown', seconds: 30 });
    for (let t = 31000; t <= 60000; t += 1000) { safety.observe(p, t); safety.tick(t); }
    expect(safety.tick(60000).phase).toBe('alarm');
  });
  it('starts the warning after 30 seconds even when the pose disappears', () => {
    const safety = createPoseSafety(); safety.start(0); safety.observe(pose(), 0);
    expect(safety.tick(29999).phase).toBe('monitoring');
    expect(safety.tick(30000).phase).toBe('countdown');
    expect(safety.tick(60000).phase).toBe('alarm');
  });
  it('keeps elapsed inactivity when the pose returns after being lost', () => {
    const safety = createPoseSafety(); safety.start(0); safety.observe(pose(), 0);
    safety.observe(pose(), 20000);
    expect(safety.tick(30000).phase).toBe('countdown');
  });
  it('asks out loud at once and every ten seconds, and starts over for a new check', () => {
    const asked = (safety: ReturnType<typeof createPoseSafety>, from: number, to: number) => { const at: number[] = []; for (let t = from; t <= to; t += 250) { const next = safety.tick(t); if (next.ask) at.push(next.seconds); } return at; };
    const safety = createPoseSafety(); safety.start(0);
    expect(asked(safety, 0, 29750)).toEqual([]);
    expect(asked(safety, 30000, 45000)).toEqual([30, 20]);
    safety.okay(45250);
    expect(asked(safety, 45500, 75000)).toEqual([]);
    expect(asked(safety, 75250, 105000)).toEqual([30, 20, 10]);
    expect(asked(safety, 105250, 120000)).toEqual([]);
  });
  it('lets counted reps vouch for an arm exercise, but only for ninety seconds', () => {
    const safety = createPoseSafety(); safety.start(0);
    for (let t = 0; t <= 119000; t += 1000) { if (t % 3000 === 0) safety.rep(t); expect(safety.tick(t).phase).toBe(t < 117000 ? 'monitoring' : 'countdown'); }
    safety.rep(119500);
    expect(safety.tick(119500).phase).toBe('countdown');
  });
  it('uses phone movement while the person is out of frame', () => {
    const safety = createPoseSafety(); safety.start(0); safety.observe(pose(), 0);
    safety.movement(25000);
    expect(safety.tick(30000).phase).toBe('monitoring');
    expect(safety.tick(55000).phase).toBe('countdown');
  });
  it('ignores camera translation but cancels for body movement', () => {
    const safety = createPoseSafety(), p = pose(); safety.start(0);
    for (let t = 0; t <= 30000; t += 1000) { safety.observe(p.map(q => ({ ...q, x: q.x + .03 })), t); safety.tick(t); }
    expect(safety.tick(30000).phase).toBe('countdown');
    const moved = p.map(q => ({ ...q })); moved[13].x += .2; moved[15].x += .2;
    safety.observe(moved, 30500);
    expect(safety.tick(30500).phase).toBe('countdown');
    safety.observe(moved, 30700);
    expect(safety.tick(30700).phase).toBe('monitoring');
  });
  it('is not fooled by guesses about hidden joints, or by one jumpy reading', () => {
    const safety = createPoseSafety(); safety.start(0);
    for (let t = 0; t <= 30000; t += 200) {
      const p = pose(); for (const i of [25, 26, 27, 28]) p[i] = { x: Math.sin(t) * .3 + .5, y: .8, visibility: .5 };
      if (t && t % 5000 === 0) p[15].x += .5;
      safety.observe(p, t);
    }
    expect(safety.tick(30000).phase).toBe('countdown');
  });
  it('sees someone training when only the upper body is in the picture', () => {
    const safety = createPoseSafety(); safety.start(0);
    for (let t = 0; t <= 90000; t += 200) {
      const lift = (1 - Math.cos(t / 2000 * 2 * Math.PI)) / 2, p = pose();
      for (const [i, x] of [[11, .4], [12, .6]] as const) { p[i] = { x, y: .3, visibility: 1 }; p[i + 2] = { x: x + (x - .5) * .5, y: .48 - lift * .16, visibility: 1 }; p[i + 4] = { x, y: .6, visibility: .2 }; }
      for (let i = 23; i < 33; i++) p[i].visibility = .05;
      safety.observe(p, t);
      expect(safety.tick(t).phase).toBe('monitoring');
    }
  });
  it('cancels the warning when the user confirms they are okay', () => {
    const safety = createPoseSafety(), p = pose(); safety.start(0);
    for (let t = 0; t <= 30000; t += 1000) { safety.observe(p, t); safety.tick(t); }
    safety.okay(30000);
    expect(safety.tick(30000).phase).toBe('monitoring');
    expect(safety.tick(32000).phase).toBe('monitoring');
  });
  it('uses shorter windows for high intensity and longer ones for holds', () => {
    const high = createPoseSafety({ stillMs: 20000, countdownMs: 20000 }); high.start(0); high.observe(pose(), 0);
    expect(high.tick(20000)).toMatchObject({ phase: 'countdown', seconds: 20 });
    expect(high.tick(40000).phase).toBe('alarm');
    const hold = createPoseSafety({ stillMs: 60000 }); hold.start(0); hold.observe(pose(), 0);
    expect(hold.tick(45000).phase).toBe('monitoring');
  });
  it('cancels a countdown when the phone moves', () => {
    const safety = createPoseSafety(), p = pose(); safety.start(0);
    for (let t = 0; t <= 30000; t += 1000) { safety.observe(p, t); safety.tick(t); }
    expect(safety.tick(30000).phase).toBe('countdown');
    safety.movement(30500);
    expect(safety.tick(30500).phase).toBe('monitoring');
  });
});
