import type { ClaimRecord } from '../../shared/types.js';
import { generateHandoverCode, hashSecret, verifySecret } from '../utils/crypto.js';

export function issueSingleUseHandoverCode(claim: ClaimRecord): {
  plaintextCode: string;
  updatedClaim: ClaimRecord;
} {
  const plaintextCode = generateHandoverCode();
  const { hash } = hashSecret(plaintextCode, claim.id);
  const masked = `${plaintextCode.slice(0, 6)}-****`;
  const expiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

  const updatedClaim: ClaimRecord = {
    ...claim,
    status: 'approved',
    handoverCodeHash: hash,
    handoverCodeHint: masked,
    handoverExpiresAt: expiresAt,
    updatedAt: new Date().toISOString(),
  };

  return { plaintextCode, updatedClaim };
}

export function verifySingleUseHandoverCode(
  claim: ClaimRecord,
  submittedCode: string,
): { valid: boolean; reason?: string } {
  if (claim.status !== 'approved') {
    return { valid: false, reason: 'Claim must be approved by a human reviewer first.' };
  }
  if (claim.handoverUsedAt) {
    return { valid: false, reason: 'This handover code has already been redeemed.' };
  }
  if (!claim.handoverCodeHash) {
    return { valid: false, reason: 'No handover code has been issued for this claim.' };
  }
  if (claim.handoverExpiresAt && Date.now() > Date.parse(claim.handoverExpiresAt)) {
    return { valid: false, reason: 'Handover code has expired.' };
  }

  const normalized = submittedCode.trim().toUpperCase();
  const matches = verifySecret(normalized, claim.handoverCodeHash, claim.id);
  if (!matches) {
    return { valid: false, reason: 'Invalid handover code.' };
  }
  return { valid: true };
}
