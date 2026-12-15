import { describe, expect, it } from 'vitest';
import { newRefreshToken, nextRefreshToken, sha256Hex } from '../src/auth/tokens';
import { NODE } from './fixtures/node-crypto';

describe('refresh token rotation matches the backend byte for byte', () => {
  it('hashes like createHash(sha256).hex', async () => {
    expect(await sha256Hex(NODE.token)).toBe(NODE.digest);
  });
  it('derives the same next token, so a resent refresh still gets the same answer', async () => {
    expect(await nextRefreshToken(NODE.token, NODE.secret)).toBe(NODE.next);
  });
  it('makes new tokens as <64 hex id>.<64 hex secret>', () => {
    const { id, token } = newRefreshToken();
    expect(id).toMatch(/^[a-f0-9]{64}$/);
    expect(token).toMatch(new RegExp(`^${id}\\.[a-f0-9]{64}$`));
  });
});
