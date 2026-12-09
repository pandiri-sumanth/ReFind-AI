import { Router } from 'express';
import { assistantChatSchema } from '../../shared/schemas.js';
import { runConversationAgent } from '../agents/conversationAgent.js';
import { analyzeItemImage } from '../agents/visionAgent.js';
import { imageUpload } from '../middleware/upload.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateId } from '../utils/crypto.js';
import { enforceQuota } from '../utils/quota.js';

export function createAssistantRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.post('/assistant/chat', imageUpload.single('image'), async (req, res, next) => {
    try {
      if (!(await enforceQuota(storage, req, res, 'assistantChat'))) return;
      let history: Array<{ role: 'user' | 'assistant'; content: string }> | undefined;
      if (typeof req.body?.history === 'string') {
        try {
          history = JSON.parse(req.body.history);
        } catch {
          history = undefined;
        }
      } else if (Array.isArray(req.body?.history)) {
        history = req.body.history;
      }

      const parsed = assistantChatSchema.safeParse({
        message: req.body?.message,
        language: req.body?.language,
        history,
      });

      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message' });
        return;
      }

      const file = req.file;
      const image = file
        ? {
            mimeType: file.mimetype,
            dataUrl: `data:${file.mimetype};base64,${file.buffer.toString('base64')}`,
          }
        : undefined;

      const result = await runConversationAgent({
        message: parsed.data.message,
        history: parsed.data.history,
        language: parsed.data.language,
        image,
      });

      await storage.addTimelineEvent({
        id: generateId('evt'),
        sessionId: req.sessionRecord!.sessionId,
        agent: 'ConversationAgent',
        action: 'situation_triage',
        summary: `Triaged "${result.intent}" (${result.urgency} urgency, ${result.source}).`,
        timestamp: new Date().toISOString(),
      });

      if (result.visionAnalysis?.source === 'gemini') {
        await storage.addTimelineEvent({
          id: generateId('evt'),
          sessionId: req.sessionRecord!.sessionId,
          agent: 'VisionAgent',
          action: 'image_analyzed',
          summary: `Analyzed attached image: ${result.visionAnalysis.summary}`,
          timestamp: new Date().toISOString(),
        });
      }

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/vision/analyze', imageUpload.single('image'), async (req, res, next) => {
    try {
      if (!(await enforceQuota(storage, req, res, 'visionAnalyze'))) return;
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please upload an image file (JPEG, PNG, or WebP).' });
        return;
      }
      const analysis = await analyzeItemImage({
        mimeType: file.mimetype,
        dataUrl: `data:${file.mimetype};base64,${file.buffer.toString('base64')}`,
      });

      await storage.addTimelineEvent({
        id: generateId('evt'),
        sessionId: req.sessionRecord!.sessionId,
        agent: 'VisionAgent',
        action: 'standalone_image_analysis',
        summary: `Vision analysis (${analysis.source}): ${analysis.summary}`,
        timestamp: new Date().toISOString(),
      });

      res.json({ analysis });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
