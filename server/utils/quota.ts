import type { Request, Response } from 'express';
import type { StorageAdapter } from '../storage/index.js';

const HOUR = 60 * 60 * 1000;

/** Per-session limits for expensive (AI / recovery) operations. IP limit is 5x the session limit. */
export const QUOTAS = {
  assistantChat: { limit: 30, windowMs: HOUR },
  visionAnalyze: { limit: 20, windowMs: HOUR },
  createCase: { limit: 20, windowMs: HOUR },
  startClaim: { limit: 10, windowMs: HOUR },
  matchSweep: { limit: 10, windowMs: HOUR },
  policeDraft: { limit: 10, windowMs: HOUR },
  recoverAttempt: { limit: 10, windowMs: 15 * 60 * 1000 },
} as const;

export type QuotaName = keyof typeof QUOTAS;

/**
 * Persistent (Firestore-backed in production) fixed-window quota. Sends 429 and returns false when
 * either the session bucket or the (looser) IP bucket is exhausted.
 */
export async function enforceQuota(
  storage: StorageAdapter,
  req: Request,
  res: Response,
  name: QuotaName,
  extraKey?: string,
): Promise<boolean> {
  const { limit, windowMs } = QUOTAS[name];
  const sessionId = req.sessionRecord?.sessionId ?? 'anon';
  const checks: Array<[string, number]> = [
    [`${name}:s:${sessionId}`, limit],
    [`${name}:ip:${req.ip ?? 'unknown'}`, limit * 5],
  ];
  if (extraKey) checks.push([`${name}:k:${extraKey}`, limit * 3]);

  for (const [key, max] of checks) {
    const { allowed } = await storage.consumeQuota(key, max, windowMs);
    if (!allowed) {
      res.status(429).json({ error: 'Too many requests for this action. Please try again later.' });
      return false;
    }
  }
  return true;
}
