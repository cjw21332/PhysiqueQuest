import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { bodyBack } from 'react-native-body-highlighter/dist/assets/bodyBack';
import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront';
import { bestSide, REGION_GROUP, REGION_MESHES, REGION_NAMES } from '../lib/muscleRegions';

const glb = readFileSync(new URL('../public/models/muscles.glb', import.meta.url));
const model = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as { nodes: { name: string }[] };
const server = [...readFileSync(new URL('../../backend/src/analytics/muscles.ts', import.meta.url), 'utf8').matchAll(/muscle: '([^']+)', slug: '([^']+)'/g)];

it('every region the server sends has meshes in the 3D model, a name and the right group', () => {
  expect(server.length).toBeGreaterThan(10);
  const names = new Set(model.nodes.map(node => node.name));
  for (const [, muscle, slug] of server) { expect(REGION_MESHES[slug], slug).toBeTruthy(); expect(REGION_NAMES[slug], slug).toBeTruthy(); expect(REGION_GROUP[slug], slug).toBe(muscle); }
  for (const mesh of Object.values(REGION_MESHES).flat()) expect(names.has(mesh), mesh).toBe(true);
  expect(new Set(Object.values(REGION_MESHES).flat()).size).toBe(Object.values(REGION_MESHES).flat().length);
});
it('uses the flat drawing’s region names, so both show the same muscles', () => {
  const flat = new Set([...bodyFront, ...bodyBack].map(region => region.slug));
  for (const slug of Object.keys(REGION_MESHES)) expect(flat.has(slug as never), slug).toBe(true);
});
it('opens on the side that shows most of the trained muscles', () => {
  expect(bestSide(['chest', 'deltoids', 'triceps'])).toBe('front');
  expect(bestSide(['upper-back', 'gluteal', 'biceps'])).toBe('back');
  expect(bestSide([])).toBe('front');
});
