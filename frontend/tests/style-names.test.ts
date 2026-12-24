import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

// Stylesheets stay loaded after a visit, so a name used by both Home charts and Coach restyles the other page:
// the chart tooltip once turned Coach's weight advice into a dark box hanging off the list.
test('Coach styles share no class name with the charts', () => {
  const names = (url: URL) => new Set(readFileSync(url, 'utf8').match(/\.ch-[a-z-]+/g));
  const charts = names(new URL('../components/charts.css', import.meta.url)), coach = new URL('../sections/Coach/', import.meta.url);
  const clashes = readdirSync(coach).filter(file => file.endsWith('.css')).flatMap(file => [...names(new URL(file, coach))].filter(name => charts.has(name)));
  assert.deepEqual(clashes, []);
});
