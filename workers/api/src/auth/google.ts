import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { Env } from '../env';
import { httpError } from './http';

export type GoogleIdentity = { uid: string; email: string; name: string };
const GOOGLE_KEYS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const EXPIRED = 'Google sign-in expired or could not be verified. Choose your Google account again.';

/** Port of GoogleIdentityService.verify(): signature, audience, issuer, verified email. */
export async function verifyGoogleIdToken(idToken: unknown, env: Env, keys: JWTVerifyGetKey = GOOGLE_KEYS): Promise<GoogleIdentity> {
  if (typeof idToken !== 'string' || !idToken.length || idToken.length > 10_000) throw httpError(401, 'Choose your Google account again.');
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(idToken, keys, { audience: env.GOOGLE_WEB_CLIENT_ID, issuer: ['accounts.google.com', 'https://accounts.google.com'] }));
  } catch (error) {
    // Network trouble fetching Google's keys is temporary; anything else is a bad or expired token.
    if (error instanceof TypeError || (error as { code?: string })?.code === 'ERR_JWKS_TIMEOUT') throw httpError(503, 'Google sign-in is temporarily unavailable. Please try again.');
    throw httpError(401, EXPIRED);
  }
  if (typeof payload.sub !== 'string' || !payload.sub || typeof payload.email !== 'string' || !payload.email || payload.email_verified !== true) throw httpError(401, EXPIRED);
  return { uid: payload.sub, email: payload.email.trim().toLowerCase(), name: typeof payload.name === 'string' ? payload.name.slice(0, 100) : '' };
}
