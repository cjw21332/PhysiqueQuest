// Encrypts the fixture profile/feedback with the Worker's src/health-crypto.ts (run by Node 24 directly) so
// Render's real code can decrypt them: backend `CHECK_WORKER=1 npx vitest run scripts/health-crypto-fixtures.spec.ts`.
import { readFileSync, writeFileSync } from 'node:fs';
import { transformFeedbackHealth, transformProfile } from '../src/health-crypto.ts';

const dir = new URL('../test/fixtures/', import.meta.url);
const fx = JSON.parse(readFileSync(new URL('health-crypto.json', dir), 'utf8'));
const env = { HEALTH_DATA_ENCRYPTION_KEY: fx.key };
const expectedFeedback = { userId: fx.owner, painLocations: ['lower back', 'left knee'], notes: 'sharp pain' };
const profile = await transformProfile(structuredClone(fx.plain), true, env);
const feedback = await transformFeedbackHealth(structuredClone(expectedFeedback), true, env);
writeFileSync(new URL('health-crypto.worker.json', dir), JSON.stringify({ profile, expectedProfile: fx.plain, feedback, expectedFeedback }, null, 1));
console.log('wrote', profile.healthNotes);
