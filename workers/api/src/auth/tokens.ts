const enc = new TextEncoder();
const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');

/** createHash('sha256').update(value).digest('hex') */
export async function sha256Hex(value: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
}

async function hmac(key: Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

/**
 * The token a refresh hands back, derived from the presented token exactly like backend session.service.ts:
 * key = HMAC(JWT_SECRET, 'refresh-rotation-v1'); next = id + '.' + HMAC(key, sha256hex(token)).
 * Deterministic, so a phone that resends a refresh gets the same answer as the first time.
 */
export async function nextRefreshToken(token: string, jwtSecret: string): Promise<string> {
  const key = new Uint8Array(await hmac(enc.encode(jwtSecret), 'refresh-rotation-v1'));
  return `${token.slice(0, 64)}.${hex(await hmac(key, await sha256Hex(token)))}`;
}

/** createHmac('sha256', secret).update(value).digest('hex') */
export async function hmacHex(secret: string, value: string): Promise<string> {
  return hex(await hmac(enc.encode(secret), value));
}

/** createHmac('sha256', secret).update(value).digest() */
export async function hmacBytes(secret: string, value: string): Promise<Uint8Array> {
  return new Uint8Array(await hmac(enc.encode(secret), value));
}

export function newRefreshToken(): { id: string; token: string } {
  const id = hex(crypto.getRandomValues(new Uint8Array(32)));
  return { id, token: `${id}.${hex(crypto.getRandomValues(new Uint8Array(32)))}` };
}
