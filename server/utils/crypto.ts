import crypto from 'node:crypto';

export function generateId(prefix: string): string {
  const rand = crypto.randomBytes(6).toString('hex');
  return `${prefix}_${rand}`;
}

export function generateCaseCode(type: 'lost' | 'found'): string {
  const tag = type === 'lost' ? 'LST' : 'FND';
  const num = crypto.randomInt(1000, 9999);
  const suffix = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `RF-${tag}-${num}${suffix}`;
}

export function hashSecret(secret: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifySecret(secret: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signSessionToken(sessionId: string, secret: string): string {
  const payload = Buffer.from(sessionId, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string, secret: string): string | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    return Buffer.from(payload, 'base64url').toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Derives the claimant's handover code from a per-claim nonce and the server secret.
 * The plaintext is never persisted: only its hash is stored, and the claimant can re-derive it
 * through an authenticated endpoint.
 */
export function deriveHandoverCode(claimId: string, nonce: string, secret: string): string {
  const mac = crypto.createHmac('sha256', secret).update(`handover:${claimId}:${nonce}`).digest();
  const partA = 100 + (mac.readUInt32BE(0) % 900);
  const partB = mac.subarray(4, 7).toString('hex').toUpperCase();
  return `RF-${partA}-${partB}`;
}

export function generateNonce(): string {
  return crypto.randomBytes(16).toString('hex');
}
