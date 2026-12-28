import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { startsByItself, TOUR, tourKey } from '../lib/tour.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const day = 86_400_000, now = Date.parse('2026-12-24T12:00:00Z'), made = (days: number) => new Date(now - days * day).toISOString();

test('starts by itself for new members only, until they turn it off', () => {
  assert.equal(startsByItself({ createdAt: made(0), off: false, now }), true);
  assert.equal(startsByItself({ createdAt: made(13), off: false, now }), true);
  assert.equal(startsByItself({ createdAt: made(15), off: false, now }), false);
  assert.equal(startsByItself({ createdAt: made(0), off: true, now }), false);
  assert.equal(startsByItself({ createdAt: undefined, off: false, now }), false);
  assert.notEqual(tourKey('a'), tourKey('b'), 'each member on a shared phone decides for themselves');
});

test('is short, and still visits every tab', () => {
  assert.ok(TOUR.length <= 7);
  for (const path of ['/home', '/coach', '/scan', '/quests', '/me']) assert.ok(TOUR.some(step => step.path === path), path);
  assert.equal(TOUR[0].path, '/home');
  assert.equal(new Set(TOUR.map(step => step.id)).size, TOUR.length);
  for (const step of TOUR) assert.ok(step.text.length <= 95, step.id);
});

test('every part a step points at still exists in the app', () => {
  const files = (dir: string): string[] => readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true }).flatMap(item => item.isDirectory() ? files(`${dir}/${item.name}`) : item.name.endsWith('.tsx') ? [read(`${dir}/${item.name}`)] : []);
  const source = [...files('sections'), ...files('components')].join('\n');
  for (const step of TOUR) for (const selector of step.target) for (const [, name, value] of selector.matchAll(/\.([a-z][\w-]*)|="([^"]+)"/g)) assert.ok(source.includes(name ?? value), `${step.id}: ${selector}`);
});

test('previous, next, skip after the first step, and the checkbox', () => {
  const tour = read('components/AppTour.tsx');
  assert.match(tour, /index > 0 && !last && <button [^\n]*>Skip tour/);
  assert.match(tour, /index > 0 && <button [^\n]*>Previous/);
  assert.match(tour, /Don&apos;t show this again/);
  assert.match(read('app/(app)/layout.tsx'), /tourSettled && <BadgeCelebrations/);
});
