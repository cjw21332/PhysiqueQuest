import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url), read = path => readFileSync(new URL(path, root), 'utf8');
const gradle = read('mobile/android/app/build.gradle').replace(/^\s*\/\/.*$/gm, '');
const excluded = [...gradle.match(/from\(mobileShellExport\) \{([\s\S]*?)\n    \}/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);

// A name can be built in code ("/welcome/${id}.webp"), so a whole folder in use stays, not only the names a search finds.
test('no file left out of the app is named by the code that runs in it', () => {
  const code = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', 'frontend/app', 'frontend/sections', 'frontend/components', 'frontend/lib', 'frontend/hooks', 'mobile'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter(path => /\.(tsx?|css|kt|java)$/.test(path) && !/test|spec|\.d\.ts/.test(path)).map(path => { try { return read(path); } catch { return ''; } }).join('\n');
  for (const name of excluded.filter(name => !name.includes('*'))) {
    assert.ok(!code.includes(name), name);
    const folder = name.split('/').slice(0, -1).join('/');
    if (folder) assert.ok(!code.includes(`/${folder}/\${`), `${name} may be built from a template`);
  }
});

test('the pages get the pose models from the phone camera\'s own copies', () => {
  assert.ok(excluded.includes('pose/*.task'));
  const handler = read('mobile/android/app/src/main/java/com/physiquequest/app/PQWebViewPackage.java');
  assert.match(handler, /"assets_" \+ file\.substring\(6, file\.length\(\) - 5\)/);
  for (const model of ['pose_landmarker_lite.task', 'pose_landmarker_full.task']) {
    assert.ok(readdirSync(new URL('mobile/assets/', root)).includes(model));
    assert.ok(readFileSync(new URL(`mobile/assets/${model}`, root)).equals(readFileSync(new URL(`frontend/public/pose/${model}`, root))), model);
  }
});

// Shrinking broke the tracker once: MediaPipe's logger looks for its own class on the call stack, and threw when R8 merged it away.
test('shrinking leaves MediaPipe, protobuf and the logger it needs untouched', () => {
  const rules = read('mobile/android/app/proguard-rules.pro');
  for (const name of ['com.google.mediapipe', 'com.google.protobuf', 'com.google.common.flogger', 'expo.modules.mediapipepose']) assert.ok(rules.includes(`-keep class ${name}.** { *; }`), name);
});
