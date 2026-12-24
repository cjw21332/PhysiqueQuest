// Runs shared/exerciseEngine.ts over clips from 81_benchmark.py (path in argv[2]); prints one JSON result per clip.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// Node strips the types; it only needs the extension that the app's bundlers infer.
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/[^.]+$/.test(name) ? `${name}.ts` : name, context) });
const { createExerciseCounter } = await import(pathToFileURL(join(root, 'shared/exerciseEngine.ts')));

const { clips } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const source = readFileSync(join(root, 'backend/src/pose-tracker/catalog-tracking.generated.ts'), 'utf8');
const catalog = JSON.parse(source.slice(source.indexOf('{', source.indexOf('CatalogTrackingRecord> =')), source.lastIndexOf('}') + 1));
console.log(JSON.stringify(clips.map(clip => {
  const row = clip.exerciseId ? catalog[clip.exerciseId] : { pattern: clip.pattern, override: clip.mode && { mode: clip.mode } };
  if (!row?.pattern) throw Error(`${clip.id} has no tracking pattern`);
  const counter = createExerciseCounter(row.pattern, { override: row.override, exerciseName: clip.name });
  clip.landmarks.forEach((points, i) => counter.update({
    timestamp: clip.times[i], aspect: clip.aspect,
    landmarks: points.map(([x, y, z, visibility]) => ({ x, y, z, visibility })),
  }));
  const { reps, partials } = counter.snapshot();
  return { reps, partials };
})));
