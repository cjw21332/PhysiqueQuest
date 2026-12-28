import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const seconds = (text, pattern) => Number(pattern.exec(text)[1].replace('_', '')) / 1000;

// Giving up before the free server woke lost the renewed login and signed people out.
test('renewing the login outlasts a sleeping server, and the page outlasts the phone', () => {
  const phone = seconds(read('deviceSession.ts'), /controller\.abort\(\), ([\d_]+)\)/);
  const page = seconds(read('../frontend/lib/nativeOfflineAccount.ts'), /status: 'error' \}\), ([\d_]+)\)/);
  assert.ok(phone >= 60 && page > phone, `${phone} ${page}`);
});
