/**
 * Health-field encryption fixtures for the Cloudflare Worker port, made with the real privacy/health-encryption.ts
 * and a fixture key (never the production key).
 *   DUMP_FIXTURES=1 npx vitest run scripts/health-crypto-fixtures.spec.ts   → workers/api/test/fixtures/health-crypto.json
 *   CHECK_WORKER=1  npx vitest run scripts/health-crypto-fixtures.spec.ts   → decrypts what the Worker wrote
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { transformFeedbackHealth, transformProfile } from '../src/privacy/health-encryption.js';

const KEY = Buffer.alloc(32, 7).toString('base64');
const OWNER = '64b7f0c2a1b2c3d4e5f60718';
const DIR = new URL('../../workers/api/test/fixtures/', import.meta.url);
const plain = () => ({ userId: OWNER, conditions: ['asthma', 'Ünïcode ✓ 💪'], healthNotes: 'Takes inhaler', contactName: 'Pat', contactPhone: '0917 000 0000', contactRelationship: 'Friend', injuries: ['knee'], healthRisks: [] as string[], name: 'not encrypted' });

describe.skipIf(!process.env.DUMP_FIXTURES)('dump health-crypto fixtures', () => {
  it('writes ciphertexts made by Node', () => {
    process.env.HEALTH_DATA_ENCRYPTION_KEY = KEY;
    const profile = transformProfile(plain(), true);
    const feedback = transformFeedbackHealth({ userId: OWNER, painLocations: ['lower back', 'left knee'], notes: 'sharp pain' }, true);
    const tampered = String(profile.healthNotes).slice(0, -2) + (String(profile.healthNotes).endsWith('A') ? 'BB' : 'AA');
    const wrongOwner = transformProfile({ ...plain(), userId: 'ffffffffffffffffffffffff' }, true).healthNotes;
    writeFileSync(new URL('health-crypto.json', DIR), JSON.stringify({ key: KEY, owner: OWNER, plain: plain(), profile, feedback, tampered, wrongOwner }, null, 1));
  });
});

describe.skipIf(!process.env.CHECK_WORKER)('check Worker ciphertexts with Node', () => {
  it('decrypts every profile and feedback value the Worker encrypted', () => {
    process.env.HEALTH_DATA_ENCRYPTION_KEY = KEY;
    const worker = JSON.parse(readFileSync(new URL('health-crypto.worker.json', DIR), 'utf8'));
    expect(transformProfile(structuredClone(worker.profile), false)).toEqual(worker.expectedProfile);
    expect(transformFeedbackHealth(structuredClone(worker.feedback), false)).toEqual(worker.expectedFeedback);
  });
});
