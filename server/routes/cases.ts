import { Router } from 'express';
import { z } from 'zod';
import { createBatchCasesSchema, createCaseItemSchema } from '../../shared/schemas.js';
import type { CaseRecord, ImageAttachment } from '../../shared/types.js';
import { imageUpload } from '../middleware/upload.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateCaseCode, generateId } from '../utils/crypto.js';
import { toPublicCaseView } from '../utils/sanitize.js';

const updateStatusSchema = z.object({
  status: z.enum([
    'reported',
    'investigating',
    'match_found',
    'verification_pending',
    'verified',
    'recovered',
    'closed',
  ]),
});

function parseBooleanFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') return val === 'true' || val === '1';
  return false;
}

function detectDuplicateCase(
  candidate: { type: string; title: string; locationText: string; ownerSessionId: string },
  existing: CaseRecord[],
): CaseRecord | undefined {
  const normTitle = candidate.title.trim().toLowerCase();
  const normLoc = candidate.locationText.trim().toLowerCase();
  const twelveHoursMs = 12 * 3600 * 1000;
  const now = Date.now();

  return existing.find((c) => {
    if (c.ownerSessionId !== candidate.ownerSessionId) return false;
    if (c.type !== candidate.type) return false;
    if (now - new Date(c.createdAt).getTime() > twelveHoursMs) return false;
    return (
      c.title.trim().toLowerCase() === normTitle &&
      c.locationText.trim().toLowerCase() === normLoc
    );
  });
}

export function createCasesRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/cases', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const mineOnly = req.query.mine === 'true';
      const typeFilter = req.query.type === 'lost' || req.query.type === 'found' ? req.query.type : null;
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

      let cases = await storage.listCases();
      if (mineOnly) {
        cases = cases.filter((c) => c.ownerSessionId === sessionId);
      }
      if (typeFilter) {
        cases = cases.filter((c) => c.type === typeFilter);
      }
      if (q) {
        cases = cases.filter((c) =>
          [c.caseCode, c.title, c.description, c.locationText, c.color, c.brand, c.category]
            .join(' ')
            .toLowerCase()
            .includes(q),
        );
      }

      res.json({
        cases: cases.map((c) => toPublicCaseView(c, sessionId)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/cases/:id', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const record = await storage.getCase(req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Case not found.' });
        return;
      }
      res.json({ case: toPublicCaseView(record, sessionId) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/cases', imageUpload.array('images', 3), async (req, res, next) => {
    try {
      const session = req.sessionRecord!;
      const files = (req.files as Express.Multer.File[] | undefined) || [];

      const images: ImageAttachment[] = files.map((f) => ({
        id: generateId('img'),
        fileName: f.originalname,
        mimeType: f.mimetype,
        sizeBytes: f.size,
        dataUrl: `data:${f.mimetype};base64,${f.buffer.toString('base64')}`,
      }));

      // Support either batch JSON ({ items: [...] }) or single multipart/JSON payload
      let parsedItems: Array<z.infer<typeof createCaseItemSchema>> = [];
      if (Array.isArray(req.body?.items)) {
        const batch = createBatchCasesSchema.safeParse(req.body);
        if (!batch.success) {
          res.status(400).json({ error: batch.error.issues[0]?.message || 'Invalid batch report' });
          return;
        }
        parsedItems = batch.data.items;
      } else {
        const single = createCaseItemSchema.safeParse({
          ...req.body,
          isSuspectedTheft: parseBooleanFlag(req.body?.isSuspectedTheft),
        });
        if (!single.success) {
          res.status(400).json({ error: single.error.issues[0]?.message || 'Invalid report fields' });
          return;
        }
        parsedItems = [single.data];
      }

      const existingCases = await storage.listCases();
      const createdCases: CaseRecord[] = [];
      const now = new Date().toISOString();

      for (let i = 0; i < parsedItems.length; i++) {
        const item = parsedItems[i];
        const duplicate = detectDuplicateCase(
          {
            type: item.type,
            title: item.title,
            locationText: item.locationText,
            ownerSessionId: session.sessionId,
          },
          existingCases,
        );

        const caseId = generateId('case');
        const caseCode = generateCaseCode(item.type);

        const record: CaseRecord = {
          id: caseId,
          caseCode,
          type: item.type,
          status: duplicate ? 'flagged' : 'reported',
          title: item.title,
          category: item.category,
          description: item.description,
          color: item.color,
          brand: item.brand,
          locationText: item.locationText || 'Unknown / not sure',
          areaHint: item.areaHint,
          incidentTimeText: item.incidentTimeText || 'Approximate / unknown',
          incidentTimestamp: item.incidentTimestamp || now,
          urgency: item.isSuspectedTheft && item.urgency === 'medium' ? 'high' : item.urgency,
          isSuspectedTheft: item.isSuspectedTheft,
          assistedForName: item.assistedForName || undefined,
          institutionalTag: item.institutionalTag || undefined,
          images: i === 0 ? images : [],
          privateEvidence: item.privateEvidence || undefined,
          ownerSessionId: session.sessionId,
          reporterLabel: item.assistedForName
            ? `Assisted report for ${item.assistedForName}`
            : session.displayName,
          ...(duplicate
            ? {
                flagReason: `Possible duplicate of ${duplicate.caseCode} submitted recently.`,
                duplicateOfCaseId: duplicate.id,
              }
            : {}),
          createdAt: now,
          updatedAt: now,
        };

        await storage.saveCase(record);
        existingCases.unshift(record);
        createdCases.push(record);

        await storage.addTimelineEvent({
          id: generateId('evt'),
          caseId: record.id,
          sessionId: session.sessionId,
          agent: duplicate ? 'TrustSafetyAgent' : 'ReportingAgent',
          action: duplicate ? 'duplicate_flagged' : 'case_created',
          summary: duplicate
            ? `${record.caseCode} flagged as potential duplicate of ${duplicate.caseCode}.`
            : `${record.caseCode} (${record.type}: ${record.title}) created and queued for matching.`,
          timestamp: now,
        });

        await storage.saveNotification({
          id: generateId('notif'),
          sessionId: session.sessionId,
          caseId: record.id,
          kind: duplicate ? 'safety_alert' : 'case_created',
          title: duplicate
            ? `Duplicate check on ${record.caseCode}`
            : `Case ${record.caseCode} registered`,
          message: duplicate
            ? `This report looks similar to ${duplicate.caseCode}. You can still track both in My Cases.`
            : `Your ${record.type} report for "${record.title}" is active. Keep your Case Code ${record.caseCode} for tracking.`,
          read: false,
          createdAt: now,
        });
      }

      res.status(201).json({
        cases: createdCases.map((c) => toPublicCaseView(c, session.sessionId)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/cases/:id/status', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const record = await storage.getCase(req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Case not found.' });
        return;
      }
      if (record.ownerSessionId !== sessionId) {
        res.status(403).json({ error: 'Only the case owner session can update case status.' });
        return;
      }

      const parsed = updateStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }

      record.status = parsed.data.status;
      record.updatedAt = new Date().toISOString();
      await storage.saveCase(record);

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: record.id,
        sessionId,
        agent: 'Coordinator',
        action: 'status_updated',
        summary: `Case ${record.caseCode} status changed to ${record.status}.`,
        timestamp: record.updatedAt,
      });

      res.json({ case: toPublicCaseView(record, sessionId) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
