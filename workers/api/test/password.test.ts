import bcrypt from 'bcryptjs';
import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/password';
import { NODE } from './fixtures/node-crypto';

describe('verifyPassword', () => {
  it('accepts a bcrypt cost-10 hash made by the backend and asks for a pbkdf2 rehash', async () => {
    const r = await verifyPassword('Passw0rd!', NODE.bcrypt10);
    expect(r.ok).toBe(true);
    expect(r.rehash).toMatch(/^pbkdf2\$sha256\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  });
  it('accepts the admin bcrypt cost-12 hash', async () => {
    expect((await verifyPassword('Adm1nPass', NODE.bcrypt12)).ok).toBe(true);
  });
  it('checks the longest passwords registration allows, to the last character', async () => {
    for (const password of ['Aa1' + 'x'.repeat(61), 'Aab1' + 'é'.repeat(34)]) { // 64 characters, and 72 bytes
      const hash = await bcrypt.hash(password, 4);
      expect((await verifyPassword(password, hash)).ok).toBe(true);
      expect((await verifyPassword(password.slice(0, -1) + '?', hash)).ok).toBe(false);
    }
  });
  it('rejects a wrong password without a rehash', async () => {
    expect(await verifyPassword('wrong', NODE.bcrypt10)).toEqual({ ok: false });
  });
  it('round-trips its own pbkdf2 hashes and does not ask to rehash them', async () => {
    const stored = await hashPassword('Passw0rd!');
    expect(await verifyPassword('Passw0rd!', stored)).toEqual({ ok: true });
    expect(await verifyPassword('Passw0rd?', stored)).toEqual({ ok: false });
  });
  it('rejects unknown or malformed hashes', async () => {
    expect(await verifyPassword('x', 'plain')).toEqual({ ok: false });
    expect(await verifyPassword('x', 'pbkdf2$sha256$abc$$')).toEqual({ ok: false });
  });
});
