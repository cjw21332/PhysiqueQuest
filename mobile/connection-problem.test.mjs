import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');

test('only development builds ask for a server address; everyone else gets the page that retries by itself', () => {
  const app = read('./App.tsx');
  assert.match(app, /\{error && !__DEV__ && <ConnectionProblem onRetry=\{reload\}/);
  assert.match(app, /\{error && __DEV__ && \(\s*<ScrollView[\s\S]*Server address/);
  assert.doesNotMatch(app.replace(/\{error && __DEV__ && \([\s\S]*?<\/ScrollView>/, ''), /Server address/);
});

test('the release page names no server, retries on reconnect and while the server is down, and waits for the camera', () => {
  const page = read('./ConnectionProblem.tsx');
  assert.doesNotMatch(page, /https?:|port 3000|server address|localhost/i);
  assert.match(page, /if \(available && wasOffline\) retry\.current\(\)/);
  assert.match(page, /setInterval\(/);
  assert.match(page, /if \(paused\) return;/);
});
