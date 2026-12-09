import { Router } from 'express';
import type { HealthResponse } from '../../shared/types.js';
import { config } from '../config.js';
import { geminiService } from '../services/gemini.js';
import type { StorageAdapter } from '../storage/index.js';

export function createHealthRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const payload: HealthResponse = {
      ok: true,
      service: 'refind-ai',
      version: '1.0.0',
      environment: config.isProd ? 'production' : config.nodeEnv,
      storageMode: storage.mode,
      geminiConfigured: geminiService.isConfigured(),
      geminiModel: geminiService.getModelName(),
      timestamp: new Date().toISOString(),
    };
    res.json(payload);
  });

  return router;
}
