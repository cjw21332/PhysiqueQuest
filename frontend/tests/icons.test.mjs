import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const svgs = join(dirname(createRequire(import.meta.url).resolve('healthicons/package.json')), 'public/icons/svg/outline');
const icons = read('sections/Home/icons.tsx');

test('Health Icons paths match the installed package', () => {
  for (const [, file, list] of read('sections/Home/healthIcons.ts').matchAll(/\/\/ (\S+)\n\s+'[\w-]+': \[(.*)\]/g)) {
    const source = [...readFileSync(join(svgs, `${file}.svg`), 'utf8').matchAll(/\sd="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual([...list.matchAll(/'([^']+)'/g)].map(match => match[1]), source, file);
  }
});

test('every icon name used by the app has a real icon, so none falls back to the star', () => {
  const used = new Map();
  const visit = dir => { for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    if (entry.isDirectory()) visit(`${dir}/${entry.name}`);
    else if (/\.tsx?$/.test(entry.name) && !/^(icons\.tsx|healthIcons\.ts)$/.test(entry.name)) {
      const source = read(`${dir}/${entry.name}`);
      for (const [, value] of source.matchAll(/(?:<Icon\b[^>]*?name=|\bicon: |\bglyph: )("[^"]+"|'[^']+'|\{[^}]*\})/g))
        for (const [, name] of value.replace(/=== ?(['"]).*?\1/g, '').matchAll(/['"]([a-zA-Z][\w-]*)['"]/g)) used.set(name, `${dir}/${entry.name}`);
    }
  } };
  for (const dir of ['app', 'components', 'sections', 'lib']) visit(dir);
  assert.ok(used.size > 60);
  for (const [name, file] of used) assert.match(icons, new RegExp(`(?:[{\\s,]|')${name}'?: `), `${name} in ${file}`);
});
