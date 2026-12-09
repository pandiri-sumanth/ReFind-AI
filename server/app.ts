import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { createSessionMiddleware } from './middleware/session.js';
import { createAssistantRouter } from './routes/assistant.js';
import { createCasesRouter } from './routes/cases.js';
import { createHealthRouter } from './routes/health.js';
import { createMatchesRouter } from './routes/matches.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createSessionRouter } from './routes/session.js';
import { createTimelineRouter } from './routes/timeline.js';
import type { StorageAdapter } from './storage/index.js';

export function createApp(storage: StorageAdapter) {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'"],
        },
      },
    }),
  );

  if (!config.isProd) {
    app.use(cors({ origin: true, credentials: true }));
  }

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => config.nodeEnv === 'test',
  });
  app.use('/api', apiLimiter);

  // Stateless health check
  app.use('/api', createHealthRouter(storage));

  // Session-authenticated API routes
  app.use('/api', createSessionMiddleware(storage));
  app.use('/api', createSessionRouter(storage));
  app.use('/api', createAssistantRouter(storage));
  app.use('/api', createCasesRouter(storage));
  app.use('/api', createMatchesRouter(storage));
  app.use('/api', createNotificationsRouter(storage));
  app.use('/api', createTimelineRouter(storage));

  // Serve compiled frontend in local/standalone production (Vercel serves dist/client via CDN)
  const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
  if (!config.isVercel && fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  // API error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    const isMulterOrValidation =
      message.includes('File too large') ||
      message.includes('Only JPEG, PNG, and WebP') ||
      message.includes('Unexpected field');

    const status = isMulterOrValidation ? 400 : 500;
    if (status === 500) {
      console.error('[server error]', err);
    }
    res.status(status).json({
      error: status === 500 && config.isProd ? 'Unexpected server error.' : message,
    });
  });

  return app;
}
