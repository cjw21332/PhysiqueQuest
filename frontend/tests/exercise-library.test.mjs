import './icon-require.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { titleCase } from './title-case-helper.mjs';

test('the plan renders its loading, error and rest-day states (Programs and Library are Coach tabs)', async () => {
  const require = createRequire(import.meta.url);
  const source = await readFile(new URL('../sections/Coach/CoachPlan.tsx', import.meta.url), 'utf8');
  const icons = await readFile(new URL('../sections/Home/icons.tsx', import.meta.url), 'utf8');
  const compile = (text, imports) => {
    const output = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', output)(imports, module, module.exports);
    return module.exports;
  };
  const actualIcons = compile(icons, require);
  for (const state of [{ loading: true, plan: null, error: '' }, { loading: false, plan: null, error: 'Backend unavailable' }, { loading: false, error: '', plan: { days: [{ index: 0, name: 'Monday', label: 'M', title: 'Rest day', isWorkoutDay: false }] } }]) {
    const { default: CoachPlan } = compile(source, name => {
      if (name.endsWith('useCoachPlan')) return { useCoachPlan: () => ({ ...state, refresh: () => {} }) };
      if (name.endsWith('/icons')) return actualIcons;
      if (name.endsWith('/titleCase')) return { titleCase };
      if (name.endsWith('/PoseTrackerEntry')) return { default: () => null };
      if (name.endsWith('/ProgramDayEditor')) return { default: () => null };
      if (name.endsWith('/WeekCheckIn')) return { default: () => null };
      if (name.endsWith('/WorkoutRoute')) return { PlanRoute: () => null, RestRoute: () => null, SavedRoute: () => null, savedLead: () => '', trained: () => true };
      if (name.endsWith('/Tone')) return { IconTile: () => null };
      if (name.endsWith('/Sheet')) return () => null;
      if (name.endsWith('/useBackendConnection')) return { useBackendConnection: () => true };
      if (name.endsWith('/ExerciseInsights')) return { default: ({ children }) => children };
      if (name.endsWith('/useWorkoutHistory')) return { useWorkoutHistory: () => ({ workouts: [], workoutLoading: false, workoutError: '' }) };
      if (name.endsWith('/catchUp')) return { catchUpSession: () => null };
      if (name.endsWith('/localDate.mjs')) return require('../lib/localDate.mjs');
    if (name.endsWith('/weightDisplay')) return { convertWeightsInText: text => text, readWeightDisplay: () => 'logged', saveWeightDisplay: () => {} };
      if (name.endsWith('/useTrainingContext')) return { useTrainingContext: () => ({ bodyKg: 75, heightCm: 175, age: 30, female: false, goal: 'General fitness', activity: '', unit: 'kg', records: [] }) };
      if (name.endsWith('/programSuggest')) return { suggestFor: () => ({ sets: 3, reps: '10', unit: 'kg', perHand: false, restSets: 90, restNext: 120, basis: 'bodyweight' }), formatLoad: () => '', formatRest: () => '1:30' };
      return require(name);
    });
    const html = renderToStaticMarkup(React.createElement(CoachPlan, { profile: {}, onStart: () => {} }));
    assert.doesNotMatch(html, /library-link-card|Browse programs/, 'no duplicate links to tabs');
    assert.match(html, state.loading ? /aria-busy="true"/ : state.plan ? /Rest day/ : /Backend unavailable/);
  }
});
