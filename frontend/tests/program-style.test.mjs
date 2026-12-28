import test from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { SPLITS, templateDays } = await jiti.import('../lib/programCatalog.ts');
const { templateToProgram } = await jiti.import('../sections/Coach/programModel.ts');
const { trainingContext } = await jiti.import('../lib/programSuggest.ts');

test('a heavy day keeps its own reps and rest, not the program style', () => {
  const heavy = SPLITS.flatMap(split => templateDays(split).map((day, index) => ({ split, day, index }))).filter(row => row.day.style);
  assert.ok(heavy.length, 'the catalog has heavy days');
  const ctx = trainingContext({ goal: 'Build muscle', activity: 'Very active', age: '27', weight: '78', weightUnit: 'kg' }, []);
  for (const { split, day, index } of heavy) {
    const rows = templateToProgram(split, ctx).days[index].exercises;
    assert.ok(rows.some(row => row.reps === day.style.reps), `${split.id} ${day.title}: ${rows.map(row => row.reps)}`);
  }
});
