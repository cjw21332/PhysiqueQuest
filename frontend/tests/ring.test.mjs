import './icon-require.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const load = async file => {
  const { outputText } = ts.transpileModule(await readFile(new URL(`../${file}`, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
  const module = { exports: {} }; new Function('require', 'module', 'exports', outputText)(require, module, module.exports); return module.exports;
};
const arcs = html => [...html.matchAll(/stroke-dasharray="([\d.]+) ([\d.]+)" stroke-dashoffset="(-?[\d.]+)"/g)].map(match => match.slice(1).map(Number));

test('a ring in parts keeps gaps, starts each part where the last ended and never passes a full circle', async () => {
  const { default: Ring } = await load('sections/Home/Ring.tsx');
  const { renderToStaticMarkup } = require('react-dom/server'), { createElement } = require('react');
  const draw = parts => arcs(renderToStaticMarkup(createElement(Ring, { parts })));
  const [[first, length, start], [, , second]] = draw([{ share: .25 }, { share: .25 }]);
  assert.ok(first < length * .25);
  assert.ok(Math.abs(second - start + length * .25) < .01);
  const over = draw([{ share: 1 }, { share: 1 }]);
  assert.ok(over.reduce((sum, [arc]) => sum + arc, 0) < length);
  assert.equal(draw([{ share: 0 }]).length, 0);
  assert.ok(Math.abs(draw([{ share: .5 }])[0][0] - length / 2) < .01);
});
