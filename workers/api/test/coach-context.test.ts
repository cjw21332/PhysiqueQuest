// The Worker's coach planner is a verbatim copy of Render's; contextHash and plans must match Node's output exactly.
import { describe, expect, it } from 'vitest';
import plannerSrc from '../../../backend/src/coach/coach-planner.ts?raw';
import curationSrc from '../../../backend/src/coach/movement-curation.ts?raw';
import bodySrc from '../../../backend/src/profile/body-index.ts?raw';
import workerPlanner from '../src/coach/coach-planner.ts?raw';
import workerCuration from '../src/coach/movement-curation.ts?raw';
import workerBody from '../src/coach/body-index.ts?raw';
import fixtures from './fixtures/coach-context.json';
import { applyFeedback, CoachPlanner } from '../src/coach/coach-planner';
import { coachProgramContext, recentFeedback } from '../src/coach/context';
import crypto from './fixtures/health-crypto.json';
import { ObjectId } from 'bson';
import { memoryDb } from './memory-db';
import type { Env } from '../src/env';

const body = (src: string) => src.replace(/\r\n/g, '\n').split('\n').filter(line => !line.startsWith('import ')).join('\n');
const strip = (p: Record<string, unknown>) => { const { weekLabel: _w, ...rest } = p; return rest; };

describe('coach planner copy', () => {
  it('planner copies match the backend files except imports', () => {
    expect(body(workerPlanner)).toBe(body(plannerSrc));
    expect(body(workerCuration)).toBe(body(curationSrc));
    expect(body(workerBody)).toBe(body(bodySrc));
  });

  it(`contextHash matches Render on all ${fixtures.cases.length} fixtures`, async () => {
    const mismatches: number[] = [];
    for (const [i, f] of fixtures.cases.entries()) {
      if ((await coachProgramContext(f.profile as never, f.values)).contextHash !== f.contextHash) mismatches.push(i);
    }
    expect(mismatches).toEqual([]);
  });

  it('plans and feedback adjustments match Render', async () => {
    for (const f of fixtures.plans) {
      const { context } = await coachProgramContext(f.profile as never, f.values);
      const plan = new CoachPlanner().build(context, fixtures.library as never, []);
      expect(strip(plan as never)).toEqual(f.plan);
      expect(strip(applyFeedback(structuredClone(plan), fixtures.feedback as never) as never)).toEqual(f.withFeedback);
    }
  });

  it('recentFeedback decrypts Render-encrypted painLocations, newest 20, blank pain is no pain', async () => {
    const userId = new ObjectId(crypto.owner);
    const rows = Array.from({ length: 22 }, (_, i) => ({ _id: new ObjectId(), userId, exercise: `E${i}`, rpe: 7, difficulty: 'right', createdAt: new Date(2026, 0, i + 1), painLocations: i === 21 ? crypto.feedback.painLocations : i === 20 ? ['  '] : [] }));
    const db = memoryDb({ workout_feedback: [...rows, { _id: new ObjectId(), userId: new ObjectId(), exercise: 'other', createdAt: new Date(2027, 0, 1) }] });
    const out = await recentFeedback(db, { HEALTH_DATA_ENCRYPTION_KEY: crypto.key } as Env, crypto.owner);
    expect(out).toHaveLength(20);
    expect(out[0]).toEqual({ exercise: 'E21', rpe: 7, difficulty: 'right', enjoyment: undefined, pain: true });
    expect(out[1].pain).toBe(false);
  });
});
