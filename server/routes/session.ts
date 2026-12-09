import { Router } from 'express';
import { recoverSessionSchema, registerRecoverySchema } from '../../shared/schemas.js';
import { config } from '../config.js';
import { setSessionCookie, toPublicSession } from '../middleware/session.js';
import type { StorageAdapter } from '../storage/index.js';
import { enforceQuota } from '../utils/quota.js';
import { generateId, hashSecret, signSessionToken, verifySecret } from '../utils/crypto.js';

export function createSessionRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/session', (req, res) => {
    const session = req.sessionRecord!;
    res.json({
      session: toPublicSession(session),
      sessionToken: req.sessionToken,
    });
  });

  router.post('/session/new-guest', async (_req, res, next) => {
    try {
      const now = new Date().toISOString();
      const sessionId = generateId('sess');
      const session = {
        sessionId,
        mode: 'guest' as const,
        displayName: 'Guest User',
        createdAt: now,
        lastActiveAt: now,
      };
      await storage.saveSession(session);
      const token = signSessionToken(sessionId, config.sessionSecret);
      setSessionCookie(res, token);
      res.status(201).json({
        session: toPublicSession(session),
        sessionToken: token,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/session/recovery-credential', async (req, res, next) => {
    try {
      const parsed = registerRecoverySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
        return;
      }

      const existing = await storage.getSessionByRecoveryHandle(parsed.data.recoveryHandle);
      const current = req.sessionRecord!;
      if (existing && existing.sessionId !== current.sessionId) {
        res.status(409).json({
          error: 'That recovery handle is already registered. Choose another handle or recover your existing session.',
        });
        return;
      }

      const { hash, salt } = hashSecret(parsed.data.recoveryPassphrase);
      current.recoveryHandle = parsed.data.recoveryHandle.trim();
      current.recoverySecretHash = hash;
      current.recoverySecretSalt = salt;
      if (parsed.data.displayName) {
        current.displayName = parsed.data.displayName;
      }
      current.lastActiveAt = new Date().toISOString();

      await storage.saveSession(current);
      res.json({
        session: toPublicSession(current),
        message: 'Recovery credential saved. You can now restore your cases from any device without OTPs.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/session/recover', async (req, res, next) => {
    try {
      const parsed = recoverSessionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recovery credentials' });
        return;
      }

      // Persistent brute-force protection: per session, per IP and per handle.
      if (
        !(await enforceQuota(
          storage,
          req,
          res,
          'recoverAttempt',
          parsed.data.recoveryHandle.trim().toLowerCase(),
        ))
      ) {
        return;
      }

      const target = await storage.getSessionByRecoveryHandle(parsed.data.recoveryHandle);
      if (!target || !target.recoverySecretHash || !target.recoverySecretSalt) {
        res.status(401).json({ error: 'Invalid recovery handle or passphrase.' });
        return;
      }

      const valid = verifySecret(
        parsed.data.recoveryPassphrase,
        target.recoverySecretHash,
        target.recoverySecretSalt,
      );
      if (!valid) {
        res.status(401).json({ error: 'Invalid recovery handle or passphrase.' });
        return;
      }

      target.mode = 'recovered';
      target.lastActiveAt = new Date().toISOString();
      await storage.saveSession(target);

      const token = signSessionToken(target.sessionId, config.sessionSecret);
      setSessionCookie(res, token);

      res.json({
        session: toPublicSession(target),
        sessionToken: token,
        message: 'Account access restored via recovery credential.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
