import { Router } from 'express';
import type { StorageAdapter } from '../storage/index.js';

export function createTimelineRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/timeline', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const caseId = typeof req.query.caseId === 'string' ? req.query.caseId : undefined;

      const [events, cases] = await Promise.all([
        storage.listTimelineEvents(caseId),
        storage.listCases(),
      ]);

      const visibleCaseIds = new Set(
        cases
          .filter((c) => c.ownerSessionId === sessionId || Boolean(c.isDemoSeed))
          .map((c) => c.id),
      );

      const scoped = events.filter(
        (evt) =>
          evt.sessionId === sessionId ||
          (evt.caseId ? visibleCaseIds.has(evt.caseId) : false),
      );

      res.json({ events: scoped });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
