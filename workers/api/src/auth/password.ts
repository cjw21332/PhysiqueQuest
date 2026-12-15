import bcrypt from 'bcryptjs';

const ITERATIONS = 100_000;
const enc = new TextEncoder();
const b64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

/** New password hash in the Worker's format: pbkdf2$sha256$<iterations>$<salt b64>$<hash b64>. Native WebCrypto, far cheaper on CPU than bcrypt. */
export async function hashPassword(plain: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return ['pbkdf2', 'sha256', String(ITERATIONS), b64(salt), b64(await pbkdf2(plain, salt, ITERATIONS))].join('$');
}

/**
 * Checks a password against a backend bcrypt hash ($2a$/$2b$, any cost) or a Worker pbkdf2 hash.
 * A correct bcrypt match returns `rehash`, which the caller stores so the next log-in skips bcrypt.
 */
export async function verifyPassword(plain: string, stored: string): Promise<{ ok: boolean; rehash?: string }> {
  if (/^\$2[aby]\$\d\d\$/.test(stored)) {
    return (await bcrypt.compare(plain, stored)) ? { ok: true, rehash: await hashPassword(plain) } : { ok: false };
  }
  const parts = stored.split('$');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256' || !/^\d+$/.test(parts[2]) || !parts[3] || !parts[4]) return { ok: false };
  let expected: Uint8Array, salt: Uint8Array;
  try { salt = unb64(parts[3]); expected = unb64(parts[4]); } catch { return { ok: false }; }
  const actual = new Uint8Array(await pbkdf2(plain, salt, Number(parts[2])));
  if (actual.length !== expected.length) return { ok: false };
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i]; // constant time
  return { ok: diff === 0 };
}
