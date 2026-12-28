import './icon-require.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
function loader(react = React, api = {}, pathname = '/me') {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const module = { exports: {} }; cache.set(file, module.exports);
    const imports = name => {
      if (name.endsWith('.css')) return {};
      if (name === 'react') return react;
      if (name === 'next/navigation') return { useRouter: () => ({ push() {} }), usePathname: () => pathname };
      if (name.endsWith('/api')) return { api };
      if (name.endsWith('/useSettings')) return { useSettings: () => ({ settings: { inactivity: true, alarmVolume: false, showLeaderboard: true, threshold: 45 }, loading: false, error: '', async updateSettings() {}, async retry() {} }) };
      if (name.endsWith('/BottomNav')) return { default: () => React.createElement('nav', {}, 'Home Coach Scan Quests Me'), __esModule: true };
      if (name.endsWith('/ForgotPasswordFlow') || /\/EmergencyAlertLog$/.test(name)) return { default: () => null, __esModule: true };
      if (name.startsWith('.')) {
        const absolute = path.resolve(path.dirname(file), name);
        if (absolute.endsWith('.mjs') && existsSync(absolute)) return require(absolute);
        const candidate = [absolute + '.tsx', absolute + '.ts'].find(existsSync);
        if (candidate) return load(candidate);
      }
      return require(name);
    };
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
    new Function('require', 'module', 'exports', outputText)(imports, module, module.exports);
    cache.set(file, module.exports); return module.exports;
  }
  return name => load(path.join(root, 'sections/Me Section', `${name}.tsx`));
}
const profile = { name: 'Alex Sample', email: 'alex@example.test', goal: 'Build muscle', age: '24', height: '179', heightUnit: 'cm', weight: '74', weightUnit: 'kg', targetWeight: '76', targetDate: '2027-03-01', gender: 'Male', activity: 'Moderate', equipment: ['Dumbbells'], days: ['Monday', 'Wednesday', 'Friday', 'Saturday'], duration: '45 min', conditions: ['Knee injury'], contactName: 'Sam Sample', contactPhone: '+639171234567', contactRelationship: 'Parent', createdAt: '2026-08-01' };
const editors = ['PersonalDataEdit', 'GoalsEdit', 'TrainingPreferenceEdit', 'HealthProfileEdit', 'EmergencyContactEdit'];

test('all five reference editors render saved profile values with shared header and footer', () => {
  const load = loader();
  for (const editor of editors) {
    const html = renderToStaticMarkup(React.createElement(load(editor).default, { profile, onBack() {}, async onSave() { return true; } }));
    assert.match(html, /class="k-bar"/);
    assert.match(html, /aria-label="Go back"/);
    assert.match(html, /Save changes/);
    assert.match(html, /disabled=""[^>]*>Save changes/);
    assert.doesNotMatch(html, /<nav/);
  }
  const personal = renderToStaticMarkup(React.createElement(load('PersonalDataEdit').default, { profile, onBack() {}, onSave() {} }));
  assert.match(personal, /value="Alex Sample"/);
  assert.match(personal, /BMI 23.1/);
});

test('every profile editor stays open after a rejected save and returns only after confirmation', async () => {
  for (const editor of editors) {
    const state = []; let cursor = 0; let returned = 0; let confirmed = false; let patch;
    const react = { ...React, useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }]; }, useMemo(fn) { return fn(); } };
    const Component = loader(react)(editor).default;
    const render = () => { cursor = 0; return Component({ profile, onBack() { returned++; }, async onSave(value) { patch = value; return confirmed; } }); };
    await render().props.onSave();
    assert.equal(returned, 0, editor);
    assert.equal(state[1], false, editor);
    confirmed = true;
    await render().props.onSave();
    assert.equal(returned, 1, editor);
    assert.ok(patch && Object.keys(patch).length > 0);
  }
});

test('account presentation remains dynamic and unit-aware rather than replacing user data with the reference identity', () => {
  const load = loader();
  const html = renderToStaticMarkup(React.createElement(load('MeSection').default, { profile }));
  assert.match(html, /Alex Sample/);
  assert.match(html, /Sam Sample/);
  assert.match(html, /76 kg/);
  assert.match(html, /4 days a week/);
  assert.match(html, /1 condition logged/);
  assert.doesNotMatch(html, /Toji Dela Cruz/);
  assert.doesNotMatch(html, /View sample profile|Test emergency alert|Emergency alert log/);
  assert.doesNotMatch(html, /Admin tools|Engagement analytics|Publish exercises and pose templates/);
  assert.match(html, /My exercises/);
  const settings = renderToStaticMarkup(React.createElement(loader(React, {}, '/me/settings')('MeSection').default, { profile }));
  assert.ok(settings.indexOf('Change password') > 0 && settings.indexOf('Change password') < settings.indexOf('Log out'));
  assert.match(settings, /Emergency alarm volume/);
  assert.doesNotMatch(settings, /Test emergency alert|Emergency alert log|Admin tools/);
  const imperial = { ...profile, height: '5', heightInches: '10', heightUnit: 'ft & in.', weight: '163', weightUnit: 'lb' };
  const personal = renderToStaticMarkup(React.createElement(load('PersonalDataEdit').default, { profile: imperial, onBack() {}, onSave() {} }));
  assert.match(personal, /5 ft 10 in/);
  assert.match(personal, /163 lb/);
  assert.match(personal, /BMI 23.4/);
});

test('the height ruler counts total inches and saves feet and inches apart', async () => {
  const state = []; let cursor = 0; let patch;
  const react = { ...React, useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }]; }, useMemo(fn) { return fn(); } };
  const Component = loader(react)('PersonalDataEdit').default;
  const imperial = { ...profile, height: '5', heightInches: '7', heightUnit: 'ft & in.' };
  const render = () => { cursor = 0; return Component({ profile: imperial, onBack() {}, async onSave(value) { patch = value; return false; } }); };
  const height = node => !node || typeof node !== 'object' ? null : node.props?.label === 'Height' && node.props.onChange ? node : [node.props?.children].flat(Infinity).map(height).find(Boolean);
  assert.equal(height(render()).props.value, '67');
  assert.equal(render().props.isDirty, false);
  height(render()).props.onChange('70');
  await render().props.onSave();
  assert.deepEqual([patch.height, patch.heightInches], ['5', '10']);
});
