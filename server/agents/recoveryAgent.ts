import type { ClaimRecord } from '../../shared/types.js';
import { deriveHandoverCode, generateNonce, hashSecret, verifySecret } from '../utils/crypto.js';

export const MAX_HANDOVER_ATTEMPTS = 5;
export const HANDOVER_LOCK_MS = 15 * 60 * 1000;
const HANDOVER_TTL_MS = 48 * 3600 * 1000;

/** Moves an awaiting claim to `approved` and stores only the hash + nonce of its handover code. */
export function issueSingleUseHandoverCode(claim: ClaimRecord, secret: string): ClaimRecord {
  const nonce = generateNonce();
  const code = deriveHandoverCode(claim.id, nonce, secret);
  const { hash } = hashSecret(code, claim.id);
  return {
    ...claim,
    status: 'approved',
    handoverNonce: nonce,
    handoverCodeHash: hash,
    handoverCodeHint: `${code.slice(0, 6)}-****`,
    handoverExpiresAt: new Date(Date.now() + HANDOVER_TTL_MS).toISOString(),
    handoverFailedAttempts: 0,
    handoverLockedUntil: undefined,
    updatedAt: new Date().toISOString(),
  };
}

/** Re-derives the plaintext code for the authorized claimant; null if none is currently valid. */
export function revealHandoverCode(claim: ClaimRecord, secret: string): string | null {
  if (claim.status !== 'approved' || !claim.handoverNonce || claim.handoverUsedAt) return null;
  if (claim.handoverExpiresAt && Date.now() > Date.parse(claim.handoverExpiresAt)) return null;
  return deriveHandoverCode(claim.id, claim.handoverNonce, secret);
}

export type HandoverCheck =
  | { valid: true }
  | { valid: false; reason: string; httpStatus: 409 | 429 | 400; claim?: ClaimRecord };

/**
 * Pure check used inside an atomic claim mutation. On a wrong code it returns an updated claim
 * (attempt counter / temporary lock) that the caller must persist.
 */
export function verifySingleUseHandoverCode(
  claim: ClaimRecord,
  submittedCode: string,
): HandoverCheck {
  if (claim.status === 'completed' || claim.handoverUsedAt) {
    return { valid: false, reason: 'This handover code has already been redeemed.', httpStatus: 409 };
  }
  if (claim.status !== 'approved') {
    return {
      valid: false,
      reason: 'Claim must be approved by a human reviewer first.',
      httpStatus: 409,
    };
  }
  if (!claim.handoverCodeHash) {
    return { valid: false, reason: 'No handover code has been issued for this claim.', httpStatus: 409 };
  }
  if (claim.handoverExpiresAt && Date.now() > Date.parse(claim.handoverExpiresAt)) {
    return { valid: false, reason: 'Handover code has expired.', httpStatus: 409 };
  }
  if (claim.handoverLockedUntil && Date.now() < Date.parse(claim.handoverLockedUntil)) {
    return {
      valid: false,
      reason: 'Too many incorrect handover attempts. Try again later.',
      httpStatus: 429,
    };
  }

  const normalized = submittedCode.trim().toUpperCase();
  if (verifySecret(normalized, claim.handoverCodeHash, claim.id)) return { valid: true };

  const attempts = (claim.handoverFailedAttempts ?? 0) + 1;
  const locked = attempts >= MAX_HANDOVER_ATTEMPTS;
  return {
    valid: false,
    reason: locked
      ? 'Too many incorrect handover attempts. Try again later.'
      : 'Invalid handover code.',
    httpStatus: locked ? 429 : 400,
    claim: {
      ...claim,
      handoverFailedAttempts: locked ? 0 : attempts,
      handoverLockedUntil: locked
        ? new Date(Date.now() + HANDOVER_LOCK_MS).toISOString()
        : claim.handoverLockedUntil,
      updatedAt: new Date().toISOString(),
    },
  };
}
