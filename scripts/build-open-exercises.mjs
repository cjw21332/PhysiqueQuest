#!/usr/bin/env node
/**
 * Builds frontend/public/open-exercises.json from Open Exercises Dataset by Laurent Wu (CC BY 4.0,
 * https://github.com/laurentwu/open-exercises-dataset) and the names in ml/data/exercisedb_catalog.json.
 * Usage: node scripts/build-open-exercises.mjs <path to a checkout with exercises/ and locales/en/>
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { classifyExercise } from '../shared/exercisePatterns.mjs';
import { buildMatchIndex, matchExercise } from '../frontend/lib/exerciseMatch.ts';

const source = process.argv[2];
if (!source) throw new Error('Give the path of the dataset checkout.');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const commit = execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const rows = readdirSync(join(source, 'exercises')).sort().map(file => ({ ...read(join(source, 'exercises', file)), ...read(join(source, 'locales/en/exercises', file)) })).filter(row => !row.deprecated);

// The library's own words for muscles and equipment, so filters and labels work across both sources.
const MUSCLE = { chest: 'pectorals', serratus: 'serratus anterior', 'front-delts': 'deltoids', 'side-delts': 'deltoids', 'rear-delts': 'deltoids', 'rotator-cuff': 'rotator cuff', lats: 'latissimus dorsi', 'upper-back': 'upper back', traps: 'traps', 'lower-back': 'lower back', abs: 'abdominals', 'hip-flexors': 'hip flexors', quads: 'quadriceps' };
const BODY = { chest: 'chest', serratus: 'chest', 'front-delts': 'shoulders', 'side-delts': 'shoulders', 'rear-delts': 'shoulders', 'rotator-cuff': 'shoulders', lats: 'back', 'upper-back': 'back', traps: 'back', 'lower-back': 'back', biceps: 'upper arms', triceps: 'upper arms', forearms: 'lower arms', abs: 'waist', obliques: 'waist', 'hip-flexors': 'upper legs', glutes: 'upper legs', abductors: 'upper legs', adductors: 'upper legs', quads: 'upper legs', hamstrings: 'upper legs', calves: 'lower legs', shins: 'lower legs', neck: 'neck' };
const TOOL = { barbell: 'Barbell', 'ez-bar': 'EZ bar', 'trap-bar': 'Trap bar', dumbbell: 'Dumbbells', kettlebell: 'Kettlebell', 'weight-plate': 'Weight plate', 'medicine-ball': 'Medicine ball', 'stability-ball': 'Stability ball', 'bosu-ball': 'BOSU ball', 'resistance-band': 'Resistance bands', 'cable-machine': 'Cable', 'smith-machine': 'Smith machine', machine: 'Machine', 'pull-up-bar': 'Pull-up bar', 'suspension-trainer': 'Suspension trainer', 'ab-wheel': 'Ab wheel', 'foam-roller': 'Foam roller', 'jump-rope': 'Jump rope', 'battle-rope': 'Battle rope', sled: 'Sled', 'gymnastic-rings': 'Rings', 'stationary-bike': 'Stationary bike', elliptical: 'Elliptical', 'stair-climber': 'Stair climber', 'ski-erg': 'SkiErg', 'arm-ergometer': 'Arm bike' };
const PLACE = new Set(['bench', 'adjustable-bench', 'preacher-bench', 'hyperextension-bench', 'dip-station', 'box']);
// The dataset states the movement; it settles names the rules can only call "whole body".
const STATED = { 'horizontal-push': 'horizontal_push', 'vertical-push': 'vertical_push', 'horizontal-pull': 'horizontal_pull', 'vertical-pull': 'vertical_pull', hinge: 'hinge', squat: 'squat', lunge: 'lunge', 'trunk-flexion': 'core_flexion', carry: 'timed_activity' };
const FIX = { 'reverse-pec-deck-fly': 'reverse_fly', 'plank-shoulder-tap': 'core_isometric', 'machine-glute-kickback': 'hip_extension', 'ski-erg': 'timed_activity', 'ankle-circle': 'calf_raise', 'wrist-circle': 'wrist_curl', 'sled-pull': 'timed_activity', 'dumbbell-step-up-to-curl': 'lunge', 'mcgill-curl-up': 'core_flexion', 'supine-elbow-press': 'whole_body' };

const differ = [];
const track = row => {
  const equipments = row.equipment.map(item => TOOL[item] ?? item);
  const found = classifyExercise({ exerciseId: row.id, name: row.name, equipments, targetMuscles: row.muscles.primary.map(item => MUSCLE[item] ?? item), instructions: row.steps });
  const timed = row.metrics.includes('duration') && !row.metrics.includes('reps'), stated = STATED[row.pattern];
  let pattern = found.pattern;
  if (/finger-curl/.test(row.id)) pattern = 'wrist_curl';
  else if (FIX[row.id]) pattern = FIX[row.id];
  else if (row.pattern === 'carry') pattern = 'timed_activity';
  else if (timed && !/_isometric|_hold|timed_/.test(pattern)) pattern = row.category === 'cardio' || row.pattern === 'carry' ? 'timed_activity' : row.pattern === 'anti-extension' ? 'core_isometric' : 'timed_hold';
  else if (!timed && /timed_|_isometric|_hold/.test(pattern)) pattern = stated && stated !== 'timed_activity' ? stated : 'whole_body';
  else if (pattern === 'whole_body' && stated) pattern = stated;
  if (stated && pattern !== stated) differ.push(`${row.id}: ${pattern}, stated ${row.pattern}`);
  return { pattern, support: found.support, ...(found.override && pattern === found.pattern ? { override: found.override } : {}) };
};

const catalog = read('ml/data/exercisedb_catalog.json');
const index = buildMatchIndex(catalog.map(row => ({ id: row.exerciseId, names: [row.name], equipment: row.equipments })));
const open = rows.map(row => {
  const tools = row.equipment.filter(item => !PLACE.has(item)), twin = [row.name, ...(row.aliases ?? [])].map(name => matchExercise(index, name, tools.join(' ') || 'bodyweight', false)).find(match => match && match.score > 0.985);
  return {
    id: row.id, name: row.name, ...(row.aliases?.length ? { aliases: row.aliases } : {}), equipment: tools.length ? [...new Set(tools.map(item => TOOL[item] ?? item.replaceAll('-', ' ')))] : ['Bodyweight'],
    primary: [...new Set(row.muscles.primary.map(item => MUSCLE[item] ?? item))], secondary: [...new Set((row.muscles.secondary ?? []).map(item => MUSCLE[item] ?? item))], body: [...new Set(row.muscles.primary.map(item => BODY[item]).filter(Boolean))],
    ...track(row), steps: row.steps, ...(row.tips?.length ? { tips: row.tips } : {}), ...(twin ? { twin: twin.id } : {}),
  };
});
// Pictures the older library lists but no longer serves (checked 2026-12-29); the same or closest open demo stands in.
const openIndex = buildMatchIndex(open.map(row => ({ id: row.id, names: [row.name, ...(row.aliases ?? [])], equipment: row.equipment }))), twinOf = new Map(open.filter(row => row.twin).map(row => [row.twin, row.id])), byId = new Map(catalog.map(row => [row.exerciseId, row]));
const stand = Object.fromEntries(read('scripts/lib/missingDemos.json').flatMap(id => {
  const match = twinOf.has(id) ? { id: twinOf.get(id), exact: true } : matchExercise(openIndex, byId.get(id).name, byId.get(id).equipments.join(' '));
  return match ? [[id, [match.id, match.exact ? 1 : 0]]] : [];
}));
writeFileSync('frontend/public/open-exercises.json', JSON.stringify({ commit, stand, open, more: catalog.map(row => [row.exerciseId, row.name, row.equipments.join(' ')]) }));
const count = {}; for (const row of open) count[row.pattern] = (count[row.pattern] ?? 0) + 1;
console.log(`${open.length} exercises, ${open.filter(row => row.twin).length} already in the library, ${open.filter(row => !row.twin).length} new. Commit ${commit}.`);
console.log(count);
console.log(`Movement differs from the stated one: ${differ.length}`); if (process.argv.includes('--list')) console.log(differ.join('\n'));

// Older backup demos stay only where the open dataset has nothing close.
for (const file of ['frontend/lib/exerciseGifFallbacks.json', 'frontend/lib/exerciseVideoFallbacks.json']) {
  const all = read(file), left = Object.fromEntries(Object.entries(all).filter(([id]) => byId.has(id) && !stand[id]));
  writeFileSync(file, `${JSON.stringify(left, null, 2)}\n`);
  console.log(`${file}: ${Object.keys(left).length} of ${Object.keys(all).length} kept`);
}
