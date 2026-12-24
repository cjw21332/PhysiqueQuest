import { describe, expect, it } from 'vitest';
import { createPoseSubjectSelector, SUBJECT_HOLD_FRAMES } from '../poseSubject';
const person = (x: number, visibility = 1) => Array.from({ length: 33 }, () => ({ x, y: .5, visibility }));
describe('central subject selection', () => {
  it('selects the central credible person independent of detector order', () => {
    const selector = createPoseSubjectSelector();
    const center = person(.5), bystander = person(.1);
    expect(selector.select([bystander, center]).landmarks).toBe(center);
    for (let i = 1; i < SUBJECT_HOLD_FRAMES; i++) expect(selector.select([person(.5, .1), bystander])).toEqual({ landmarks: [], changed: false });
    expect(selector.select([person(.5, .1), bystander]).changed).toBe(true);
  });
  it('ignores one bad detection and does not mistake hips leaving a close view for another person', () => {
    const selector = createPoseSubjectSelector();
    const bentOver = (hips: number) => person(.2).map((p, i) => i === 23 || i === 24 ? { ...p, x: .9, visibility: hips } : p);
    selector.select([bentOver(1)]);
    for (const hips of [.2, 1, .2, .2, 1]) expect(selector.select([bentOver(hips)])).toMatchObject({ changed: false, landmarks: { length: 33 } });
    expect(selector.select([person(.95)]).landmarks).toEqual([]);
    expect(selector.select([bentOver(1)])).toMatchObject({ changed: false, landmarks: { length: 33 } });
  });
  it('ignores unobservable torsos and preserves identity through a missing frame', () => {
    const selector = createPoseSubjectSelector();
    selector.select([person(.5)]);
    expect(selector.select([person(.5, .1)]).landmarks).toEqual([]);
    expect(selector.select([person(.51)]).changed).toBe(false);
  });
});
