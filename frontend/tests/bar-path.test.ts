import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlateTracker, findCircles, followPlate, type Gray } from '../lib/barPath.ts';
import { bodyScale, reviewMovement, sceneCuts, type Joint, type Sample } from '../lib/movementReview.ts';

const CM = 0.5; // centimetres per pixel
const rad = (deg: number) => deg * Math.PI / 180;
/** Side-on lifter facing right, standing, forearm swinging about the elbow. `elbow` is the joint angle; `lean` tips the torso back. */
function curl(t: number, elbow: number, lean = 0): Sample {
  const body: Joint[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 })), put = (i: number, x: number, y: number) => { body[i] = { x, y, visibility: 1 }; };
  const hip = { x: 200, y: 300 }, shoulder = { x: hip.x - 100 * Math.sin(rad(lean)), y: hip.y - 100 * Math.cos(rad(lean)) }, joint = { x: shoulder.x, y: shoulder.y + 60 };
  put(23, hip.x, hip.y); put(11, shoulder.x, shoulder.y); put(0, shoulder.x + 15, shoulder.y - 30); put(13, joint.x, joint.y); put(25, 200, 385); put(27, 200, 470); put(29, 195, 475); put(31, 225, 475);
  put(15, joint.x + 50 * Math.sin(rad(180 - elbow)), joint.y + 50 * Math.cos(rad(180 - elbow)));
  return { t, body };
}
function set(reps: { low?: number; lean?: number; up?: number; down?: number }[]) {
  const out: Sample[] = []; let t = 0;
  const step = (angle: number, lean = 0) => { out.push(curl(t, angle, lean)); t += 80; };
  for (const { low = 45, lean = 0, up = 1.2, down = 1.8 } of reps) {
    for (let i = 0; i < 6; i++) step(165);
    const rise = Math.round(up / 0.08), fall = Math.round(down / 0.08);
    for (let i = 1; i <= rise; i++) { const s = 0.5 - 0.5 * Math.cos(Math.PI * i / rise); step(165 - (165 - low) * s, lean * s); }
    for (let i = 0; i < 4; i++) step(low, lean);
    for (let i = 1; i <= fall; i++) { const s = 0.5 + 0.5 * Math.cos(Math.PI * i / fall); step(165 - (165 - low) * s, lean * s); }
  }
  for (let i = 0; i < 6; i++) step(165);
  return out;
}
const review = (reps: Parameters<typeof set>[0]) => reviewMovement(set(reps), 'curl', { cmPerPx: CM });

test('measures a clean dumbbell set without any plate', () => {
  const result = review([{}, {}, {}]);
  assert.equal(result.reps.length, 3);
  assert.equal(result.fixFirst, null);
  assert.equal(result.tracked, 'your hands');
  assert.equal(result.guide, 'anchor');
  for (const rep of result.reps) {
    assert.ok(rep.good && rep.driftCm < 2, JSON.stringify(rep.faults));
    assert.ok(Math.abs(rep.travelCm - 120 * Math.PI / 180 * 25) < 6, `travel ${rep.travelCm}`);
    assert.ok(rep.lowerSeconds! > 1.2 && rep.seconds < 1.3);
  }
});
test('names swinging, short reps and dropped weights, worst first', () => {
  assert.equal(review([{ lean: 25 }, { lean: 25 }]).fixFirst?.id, 'swing');
  const short = review([{}, {}, { low: 95 }]);
  assert.deepEqual(short.reps.map(rep => rep.good), [true, true, false]);
  assert.equal(short.fixFirst?.id, 'range');
  const dropped = review([{ down: 0.4 }, { down: 0.4 }]);
  assert.equal(dropped.fixFirst?.id, 'dropped');
  assert.ok(dropped.reps.every(rep => rep.good), 'a fast lowering is a tip, not a failed rep');
  assert.equal(review([{ up: 0.9 }, { up: 1 }, { up: 2.6 }]).fixFirst?.id, 'slowing');
});
test('scale comes from height, and an empty or still video gives no reps', () => {
  assert.ok(Math.abs(bodyScale(set([{}]), 174)! - 0.288 * 174 / 100) < 0.03);
  assert.equal(bodyScale([], 170), null);
  assert.deepEqual(reviewMovement([], 'curl', { cmPerPx: CM }).reps, []);
  assert.deepEqual(reviewMovement(Array.from({ length: 40 }, (_, i) => curl(i * 80, 165)), 'curl', { cmPerPx: CM }).reps, []);
});

const draw = (cx: number, cy: number, plate = true): Gray => { const width = 200, height = 300, data = new Uint8Array(width * height); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const d = Math.hypot(x - cx, y - cy), clock = Math.hypot(x - 40, y - 60); data[y * width + x] = clock < 24 ? 40 : plate && d < 5 ? 230 : plate && d < 14 ? 60 : plate && d < 30 ? 90 + 20 * Math.sin(Math.atan2(y - cy, x - cx) * 5) : 180 + ((x * 7 + y * 13) % 7); } return { data, width, height }; };
test('follows a moving plate and reports when it is gone', () => {
  const track = createPlateTracker(draw(100, 220), { x: 100, y: 220 }, 30);
  for (let i = 1; i <= 20; i++) { const found = track(draw(100 + i * 0.5, 220 - i * 5)); assert.ok(found && Math.hypot(found.x - 100 - i * 0.5, found.y - 220 + i * 5) < 1.5, `frame ${i}`); }
  assert.equal(track(draw(0, 0, false)), null);
});
test('finds the plate the lifter moves and ignores a clock on the wall', () => {
  assert.ok(findCircles(draw(110, 200), { x: 100, y: 190 }, 60, 20, 45).some(circle => Math.hypot(circle.x - 110, circle.y - 200) < 3 && Math.abs(circle.r - 30) < 3));
  const heights = Array.from({ length: 30 }, (_, i) => 200 - 40 * (0.5 - 0.5 * Math.cos(i / 29 * 2 * Math.PI)));
  const hands = heights.map(y => ({ x: 95, y: y - 5 }));
  const plate = followPlate(heights.map(y => draw(110, y)), hands, 80, 0.75);
  assert.ok(plate && Math.abs(plate.radius - 30) < 4 && plate.points.every((p, i) => !p || Math.abs(p.y - heights[i]) < 3));
  assert.equal(followPlate(heights.map(() => draw(0, 0, false)), hands, 80, 0.75), null);
});
test('never jumps to a lookalike, and drops a plate that outruns the hands', () => {
  const heights = Array.from({ length: 40 }, (_, i) => 200 - 60 * (0.5 - 0.5 * Math.cos(i / 39 * 4 * Math.PI))), hands = heights.map(y => ({ x: 105, y }));
  // For a few frames the real plate is hidden and an identical one shows up well away from the hands.
  const frames = heights.map((y, i) => (i > 16 && i < 22 ? draw(165, y - 45) : draw(110, y)));
  const plate = followPlate(frames, hands, 80, 0.75);
  assert.ok(plate);
  plate.points.forEach((p, i) => assert.ok(!p || Math.abs(p.y - heights[i]) < 25, `frame ${i}`));
  assert.ok(plate.points.slice(24).every((p, i) => p && Math.abs(p.y - heights[24 + i]) < 3), 'picks the real plate up again');
  const slower = heights.map(y => ({ x: 105, y: 200 - (200 - y) * 0.55 }));
  assert.equal(followPlate(heights.map(y => draw(110, y)), slower, 80, 0.75), null);
});
test('ignores a plate moving on a slide with no lifter in it', () => {
  const lift = Array.from({ length: 40 }, (_, i) => 200 - 60 * (0.5 - 0.5 * Math.cos(i / 39 * 4 * Math.PI))), blank = Array.from({ length: 6 }, () => null), heights = [...lift, ...blank, ...lift];
  const plate = followPlate(heights.map(y => (y === null ? draw(0, 0, false) : draw(110, y))), heights.map((y, i) => (y !== null && i < 40 ? { x: 105, y } : null)), 80, 0.75);
  assert.ok(plate && plate.points.slice(0, 40).every(Boolean));
  assert.ok(plate.points.slice(46).every(p => p === null));
});
test('a rep cannot span a cut to another scene', () => {
  assert.deepEqual(sceneCuts([0, 1, 2, 11, 1, 67, 1]), [false, false, false, false, false, true, false]);
  assert.ok(!sceneCuts([5, 20, 5, 21, 19, 5]).some(Boolean), 'big movement is not a cut');
  const samples = set([{}, {}, {}]), whole = reviewMovement(samples, 'curl', { cmPerPx: CM }).reps;
  samples[Math.round((whole[2].start + whole[2].top) / 2)].cut = true;
  assert.equal(reviewMovement(samples, 'curl', { cmPerPx: CM }).reps.length, 2);
});
test('an exercise without rules of its own is still measured, with no made-up form faults', () => {
  const samples = set([{ lean: 25 }, { lean: 25 }, { lean: 25 }]), general = reviewMovement(samples, null, { cmPerPx: CM });
  assert.equal(general.reps.length, 3);
  assert.ok(general.reps.every(rep => rep.good && rep.travelCm > 30 && !rep.faults.includes('swing')));
});
