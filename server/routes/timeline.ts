import { Router } from 'express';
import type { StorageAdapter } from '../storage/index.js';

export function createTimelineRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/timeline', async (req, res, next) => {
    try {
      const caseId = typeof req.query.caseId === 'string' ? req.query.caseId : undefined;
      const events = await storage.listTimelineEvents(caseId);
      res.json({ events });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
