import { Router } from 'express';
import type { StorageAdapter } from '../storage/index.js';

export function createNotificationsRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/notifications', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const notifications = await storage.listNotifications(sessionId);
      const unreadCount = notifications.filter((n) => !n.read).length;
      res.json({ notifications, unreadCount });
    } catch (err) {
      next(err);
    }
  });

  router.post('/notifications/:id/read', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const ok = await storage.markNotificationRead(sessionId, req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
