// Coach zod schemas are verbatim copies of the backend's; parity holds by construction while the text matches.
import { describe, expect, it } from 'vitest';
import savedSrc from '../../../backend/src/coach/saved-program.schema.ts?raw';
import personalSrc from '../../../backend/src/coach/personal-exercise.schema.ts?raw';
import serviceSrc from '../../../backend/src/coach/coach.service.ts?raw';
import workerSrc from '../src/schemas/coach.ts?raw';
import { dayUpdateSchema, personalExerciseSchema, savedProgramSchema, weekUpdateSchema } from '../src/schemas/coach';

const blocks = (src: string) => src.split('// --- verbatim: ').slice(1).map(part => {
  const [name, ...rest] = part.split('\n');
  return { name: name.trim(), body: rest.join('\n').split('// --- end')[0].trim() };
});
const norm = (s: string) => s.replace(/\r\n/g, '\n');

describe('coach validation', () => {
  it('every verbatim block appears unchanged in its backend file', () => {
    const sources: Record<string, string> = { 'saved-program.schema.ts': savedSrc, 'personal-exercise.schema.ts': personalSrc, 'coach.service.ts': serviceSrc };
    const found = blocks(norm(workerSrc));
    expect(found.map(b => b.name).sort()).toEqual(Object.keys(sources).sort());
    for (const b of found) expect(norm(sources[b.name])).toContain(b.body);
  });

  it('trims and rejects like zod', () => {
    const ex = { exerciseId: ' e1 ', name: ' Row ', targetMuscle: 'Back', equipment: 'Cable', sets: 3, unit: 'kg', restSets: 60, restNext: 90 };
    const ok = savedProgramSchema.safeParse({ id: 'p1', name: ' Mine ', source: 'custom', days: [{ id: 'd1', title: 'A', exercises: [ex] }] });
    expect(ok.success && ok.data.name).toBe('Mine');
    expect(ok.success && ok.data.days[0].exercises[0].exerciseId).toBe('e1');
    expect(savedProgramSchema.safeParse({ id: 'p1', name: 'x', source: 'custom', days: [{ id: 'd1', title: 'A', exercises: [] }] }).success).toBe(false);
    expect(personalExerciseSchema.safeParse({ _id: 'x-1', name: 'a', targetMuscle: 'b', equipment: 'c', pose: 'missing' }).success).toBe(false);
    const v = 'a'.repeat(64), day = { dayIndex: 1, title: 'Push', exercises: [] };
    expect(dayUpdateSchema.safeParse({ programVersion: v, ...day }).success).toBe(true);
    expect(weekUpdateSchema.safeParse({ programVersion: v, days: [day, day] }).success).toBe(false);
  });
});
