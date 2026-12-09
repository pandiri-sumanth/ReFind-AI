import type { NextFunction, Request, Response } from 'express';
import type { PublicSessionView, SessionRecord } from '../../shared/types.js';
import { config } from '../config.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateId, signSessionToken, verifySessionToken } from '../utils/crypto.js';

export const SESSION_COOKIE_NAME = 'refind_session';
const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

declare global {
  namespace Express {
    interface Request {
      sessionRecord?: SessionRecord;
      sessionToken?: string;
    }
  }
}

export function toPublicSession(session: SessionRecord): PublicSessionView {
  return {
    sessionId: session.sessionId,
    mode: session.mode,
    displayName: session.displayName,
    hasRecoveryCredential: Boolean(session.recoveryHandle && session.recoverySecretHash),
    recoveryHandle: session.recoveryHandle,
    createdAt: session.createdAt,
  };
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function createSessionMiddleware(storage: StorageAdapter) {
  return async function sessionMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const headerToken = req.header('x-session-token');
      const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      const rawToken = headerToken || cookieToken || '';

      let sessionId = rawToken ? verifySessionToken(rawToken, config.sessionSecret) : null;
      let session = sessionId ? await storage.getSession(sessionId) : null;

      if (!session) {
        const now = new Date().toISOString();
        sessionId = generateId('sess');
        session = {
          sessionId,
          mode: 'guest',
          displayName: 'Guest User',
          createdAt: now,
          lastActiveAt: now,
        };
        await storage.saveSession(session);
        const signed = signSessionToken(sessionId, config.sessionSecret);
        setSessionCookie(res, signed);
        req.sessionToken = signed;
      } else {
        // Avoid a Firestore write on every request: refresh activity at most every 5 minutes.
        const lastActive = Date.parse(session.lastActiveAt);
        if (Number.isNaN(lastActive) || Date.now() - lastActive > SESSION_TOUCH_INTERVAL_MS) {
          session.lastActiveAt = new Date().toISOString();
          await storage.saveSession(session);
        }
        req.sessionToken = rawToken;
      }

      req.sessionRecord = session;
      next();
    } catch (err) {
      next(err);
    }
  };
}
