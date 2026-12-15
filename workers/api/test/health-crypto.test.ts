// Health-field encryption must read what Render wrote and write what Render can read (spec §1).
// Fixtures come from the real privacy/health-encryption.ts (backend/scripts/health-crypto-fixtures.spec.ts).
import { describe, expect, it } from 'vitest';
import { transformFeedbackHealth, transformProfile } from '../src/health-crypto';
import fx from './fixtures/health-crypto.json';

const env = { HEALTH_DATA_ENCRYPTION_KEY: fx.key };
const clone = <T>(v: T): T => structuredClone(v);

describe('health-field encryption', () => {
  it('decrypts every profile ciphertext Node wrote, leaving other fields alone', async () => {
    expect(await transformProfile(clone(fx.profile), false, env)).toEqual(fx.plain);
  });

  it('decrypts feedback ciphertexts (feedback scope)', async () => {
    expect(await transformFeedbackHealth(clone(fx.feedback), false, env)).toEqual({ userId: fx.owner, painLocations: ['lower back', 'left knee'], notes: 'sharp pain' });
  });

  it('encrypts into the pqenc:v1:<iv>.<tag>.<body> shape and round-trips', async () => {
    const encrypted = await transformProfile(clone(fx.plain), true, env);
    for (const value of [encrypted.healthNotes, ...(encrypted.conditions as string[]), encrypted.contactPhone]) {
      expect(value).toMatch(/^pqenc:v1:[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$/);
    }
    expect(encrypted.name).toBe('not encrypted');
    expect(encrypted.healthRisks).toEqual([]);
    expect(await transformProfile(encrypted, false, env)).toEqual(fx.plain);
  });

  it('keeps an already-encrypted value unchanged on encrypt (after authenticating it)', async () => {
    expect((await transformProfile(clone(fx.profile), true, env)).healthNotes).toBe(fx.profile.healthNotes);
  });

  it('passes plaintext legacy rows through on decrypt', async () => {
    expect(await transformProfile(clone(fx.plain), false, env)).toEqual(fx.plain);
  });

  it("refuses tampered, wrong-owner and keyless reads with Render's error", async () => {
    await expect(transformProfile({ ...clone(fx.plain), healthNotes: fx.tampered }, false, env)).rejects.toThrow('Health data encryption unavailable');
    await expect(transformProfile({ ...clone(fx.plain), healthNotes: fx.wrongOwner }, false, env)).rejects.toThrow('Health data encryption unavailable');
    await expect(transformProfile(clone(fx.profile), false, {})).rejects.toThrow('Health data encryption unavailable');
    await expect(transformProfile({ ...clone(fx.profile), userId: 'not-an-object-id' }, false, env)).rejects.toThrow('Health data encryption unavailable');
  });

  it('refuses a key that does not re-encode to the same base64', async () => {
    await expect(transformProfile(clone(fx.plain), true, { HEALTH_DATA_ENCRYPTION_KEY: 'AAAA' })).rejects.toThrow('Health data encryption unavailable');
    await expect(transformProfile(clone(fx.plain), true, { HEALTH_DATA_ENCRYPTION_KEY: fx.key.replace(/=$/, '') })).rejects.toThrow('Health data encryption unavailable');
  });

  it("leaves '' and non-strings untouched, and with no key stores plaintext", async () => {
    expect(await transformProfile({ userId: fx.owner, healthNotes: '', conditions: [] }, true, env)).toEqual({ userId: fx.owner, healthNotes: '', conditions: [] });
    expect(await transformProfile(clone(fx.plain), true, {})).toEqual(fx.plain);
  });
});
