import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { titleCase } from './title-case-helper.mjs';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { createElement } from 'react';
import { exerciseHistory } from '../lib/trainingProgress.ts';

const require = createRequire(import.meta.url);
const module = { exports: {} };
let history = { workouts: [], workoutLoading: false, workoutError: null };
const { outputText } = ts.transpileModule(readFileSync(new URL('../sections/Coach/WorkoutReport.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
new Function('require', 'module', 'exports', outputText)(name => name.endsWith('/Charts') ? { SetBars: () => null } : name.endsWith('/shareCard') || name.endsWith('/ShareSheet') ? { default: () => null } : name === './WorkoutFeedback' ? { default: () => null, answerKey: name => name, cachedAnswers: () => ({}) } : name === '../../components/PageBar' ? { default: ({ title, backLabel }) => createElement('header', null, createElement('button', { 'aria-label': backLabel }), title) } : name === './WorkoutKeypad' ? { effortLabel: String, readEffortScale: () => 'rpe' } : name === './SessionFeedback' || name === './FormReport' ? { default: () => null } : name.endsWith('/Tone') ? { IconTile: () => null } : name.endsWith('/useWorkoutHistory') ? { useWorkoutHistory: () => history } : name.endsWith('/trainingProgress') ? { exerciseHistory } : name === '../Home/icons' ? { Icon: () => null } : name.endsWith('/titleCase') ? { titleCase } : name.endsWith('/shareImage') || name.endsWith('/api') || name.endsWith('.css') ? {} : require(name), module, module.exports);
const Report = module.exports.default;
const workout = { _id: 'saved', exerciseIds: ['bench', 'press'], startedAt: '2026-10-19T08:00:00Z', status: 'completed', durationSeconds: 2536 };

test('reference report preserves saved duration, exercise count, status and confirmed results', () => {
  const html = renderToStaticMarkup(createElement(Report,{ workout: { ...workout, exerciseResults: [{ exerciseId: 'bench', reps: 37, loadKg: 22 }] } }));
  assert.match(html, /42<small>min/);
  assert.equal(html.match(/class="ch-result"/g).length, 2);
  assert.match(html, /Workout complete/);
  assert.match(html, /Confirmed results/);
  assert.match(html, /37 reps/);
  assert.match(html, /22 kg/);
  assert.match(html, /Back to Coach/);
});

test('reference report explains missing results without fabricated metrics', () => {
  const html = renderToStaticMarkup(createElement(Report,{ workout }));
  assert.match(html, /No sets logged/);
  assert.doesNotMatch(html, /88%|312 kcal|New personal record|mission done/);
  assert.doesNotMatch(html, /Volume/);
});

test('report calculates volume from completed sets instead of aggregate peak loads', () => {
  const html = renderToStaticMarkup(createElement(Report,{ workout: { ...workout,
    sets: [{ exerciseId: 'bench', reps: 10, loadKg: 10, status: 'completed' }, { exerciseId: 'bench', reps: 10, loadKg: 20, status: 'completed' }, { exerciseId: 'press', reps: 100, loadKg: 50, status: 'skipped' }],
    exerciseResults: [{ exerciseId: 'bench', reps: 20, loadKg: 20 }],
  } }));
  assert.match(html, /Volume<\/dt><dd>300<small>kg/);
  assert.doesNotMatch(html, /400 kg|5,300 kg/);
});

test('report does not invent a volume from aggregate-only records', () => {
  const html = renderToStaticMarkup(createElement(Report,{ workout: { ...workout, exerciseResults: [{ exerciseId: 'bench', reps: 20, loadKg: 20 }] } }));
  assert.doesNotMatch(html, /Volume/);
  assert.doesNotMatch(html, /400 kg/);
});

test('a personal best needs an earlier workout to beat, and is not claimed when history failed to load', () => {
  const set = (loadKg, extra) => ({ setId: 'bench:0', exerciseId: 'bench', setIndex: 0, reps: 8, loadKg, status: 'completed', ...extra });
  const render = (sets, next) => { history = { workouts: [], workoutLoading: false, workoutError: null, ...next }; return renderToStaticMarkup(createElement(Report, { workout: { ...workout, sets } })); };
  const past = (loadKg, startedAt = '2026-10-12T08:00:00Z') => ({ _id: startedAt, status: 'completed', startedAt, sets: [set(loadKg)] });
  assert.match(render([set(60)], { workouts: [past(55)] }), /New personal best.*Bench.*Up from 55 kg.*60 kg/s);
  assert.doesNotMatch(render([set(60)], { workouts: [] }), /personal best/);
  assert.doesNotMatch(render([set(60)], { workouts: [past(60)] }), /personal best/);
  assert.doesNotMatch(render([set(60, { setType: 'warmup' })], { workouts: [past(55)] }), /personal best/);
  assert.doesNotMatch(render([set(60)], { workouts: [past(55, '2026-10-20T08:00:00Z')] }), /personal best/);
  assert.doesNotMatch(render([set(60)], { workouts: [past(55)], workoutError: 'offline' }), /personal best/);
});
