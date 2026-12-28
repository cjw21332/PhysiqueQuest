import { readFileSync } from 'node:fs';
import { beforeAll, expect, test, vi } from 'vitest';
import { trackingRow } from '../lib/exerciseLookup';

beforeAll(() => { vi.stubGlobal('fetch', async () => new Response(readFileSync(new URL('../public/open-exercises.json', import.meta.url)))); });
const pattern = async (name: string, equipment = '', timed = false) => (await trackingRow({ exerciseId: 'note-x', name, equipment }, timed)).tracked?.pattern;

test('the camera follows the movement a written name means', async () => {
  expect(await pattern('Overhand Dumbbell Row')).toBe('horizontal_pull');
  expect(await pattern('Dumbbell Standing Neutral-Grip Press')).toBe('vertical_push');
  expect(await pattern('Cable Crossover Reverse Fly')).toBe('reverse_fly');
  expect(await pattern('Overhead Triceps', 'Dumbbells')).toBe('triceps_extension');
  expect(await pattern('Standing Low-To-High Dumbbell Fly', 'Dumbbells')).toBe('chest_fly');
  expect(await pattern('Zercher Moonwalk')).toBeTruthy();
  expect(await pattern('Overhand Dumbbell Row', '', true)).toBe('timed_hold');
});
