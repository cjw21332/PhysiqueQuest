// Port of backend/src/privacy/health-encryption.ts on Web Crypto (spec §1). Kept free of imports and non-erasable
// TypeScript so Node can run it directly (scripts/health-crypto-worker-fixture.mjs) for the cross-check with Render's code.

export const HEALTH_FIELDS = ['conditions', 'healthNotes', 'contactName', 'contactPhone', 'contactRelationship', 'injuries', 'healthRisks'] as const;
const PREFIX = 'pqenc:v1:';
const UNAVAILABLE = 'Health data encryption unavailable';
type KeyEnv = { HEALTH_DATA_ENCRYPTION_KEY?: string };
type HealthRecord = Record<string, unknown>;

const fromBase64 = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const toBase64Url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (value: string) => fromBase64(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4));

const keys = new Map<string, Promise<CryptoKey>>();
/** Raw 32-byte key from canonical padded base64, exactly as encryptionKey() accepts it; undefined when unset. */
function encryptionKey(env: KeyEnv): Promise<CryptoKey> | undefined {
  const value = env.HEALTH_DATA_ENCRYPTION_KEY;
  if (!value) return undefined;
  let cached = keys.get(value);
  if (!cached) {
    let bytes: Uint8Array;
    try { bytes = fromBase64(value); } catch { throw new Error(UNAVAILABLE); }
    if (bytes.length !== 32 || toBase64(bytes) !== value) throw new Error(UNAVAILABLE);
    cached = crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    keys.set(value, cached);
  }
  return cached;
}

async function transform(value: unknown, owner: unknown, field: string, encrypt: boolean, env: KeyEnv, scope = 'profile'): Promise<unknown> {
  if (typeof value !== 'string' || value === '') return value;
  try {
    const key = encryptionKey(env);
    if (!key) {
      if (value.startsWith(PREFIX)) throw new Error();
      return value;
    }
    if (!/^[a-f0-9]{24}$/i.test(String(owner))) throw new Error();
    const additionalData = new TextEncoder().encode(`${scope}:${owner}:${field}`);
    if (value.startsWith(PREFIX)) {
      const parts = value.slice(PREFIX.length).split('.');
      if (parts.length !== 3) throw new Error();
      const [iv, tag, body] = parts.map(fromBase64Url);
      if (iv.length !== 12 || tag.length !== 16) throw new Error();
      const sealed = new Uint8Array(body.length + 16);
      sealed.set(body); sealed.set(tag, body.length);
      const plain = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true }) /* Buffer#toString keeps a BOM */.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData, tagLength: 128 }, await key, sealed));
      return encrypt ? value : plain;
    }
    if (!encrypt) return value;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData, tagLength: 128 }, await key, new TextEncoder().encode(value)));
    return PREFIX + [iv, sealed.slice(-16), sealed.slice(0, -16)].map(toBase64Url).join('.');
  } catch {
    throw new Error(UNAVAILABLE);
  }
}

/** transformProfile(): encrypt or decrypt the health fields in place (array entries use `field.index` in the AAD). */
export async function transformProfile<T extends HealthRecord>(profile: T, encrypt: boolean, env: KeyEnv): Promise<T> {
  for (const field of HEALTH_FIELDS) {
    const value = profile[field];
    const result = Array.isArray(value)
      ? await Promise.all(value.map((entry, index) => transform(entry, profile.userId, `${field}.${index}`, encrypt, env)))
      : await transform(value, profile.userId, field, encrypt, env);
    const changed = Array.isArray(value) && Array.isArray(result) ? value.some((entry, index) => entry !== result[index]) : value !== result;
    if (value !== undefined && changed) (profile as HealthRecord)[field] = result;
  }
  return profile;
}

/** transformFeedbackHealth(): pain locations and notes, AAD scope 'feedback'. */
export async function transformFeedbackHealth<T extends HealthRecord>(record: T, encrypt: boolean, env: KeyEnv): Promise<T> {
  const owner = record.userId;
  if (Array.isArray(record.painLocations)) {
    (record as HealthRecord).painLocations = await Promise.all(record.painLocations.map((entry, index) => transform(entry, owner, `painLocations.${index}`, encrypt, env, 'feedback')));
  }
  if (record.notes !== undefined) (record as HealthRecord).notes = await transform(record.notes, owner, 'notes', encrypt, env, 'feedback');
  return record;
}
