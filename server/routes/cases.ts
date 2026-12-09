import { Router } from 'express';
import { z } from 'zod';
import { createBatchCasesSchema, createCaseItemSchema } from '../../shared/schemas.js';
import type { CaseRecord, ImageAttachment } from '../../shared/types.js';
import { generatePoliceComplaintDraft } from '../agents/authorityAgent.js';
import { coordinateNewCase } from '../agents/coordinator.js';
import { assessCaseSafety } from '../agents/trustSafetyAgent.js';
import { runMatchingForCase } from '../agents/matchingAgent.js';
import { imageUpload } from '../middleware/upload.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateCaseCode, generateId } from '../utils/crypto.js';
import { enforceQuota } from '../utils/quota.js';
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

const updateCaseDetailsSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  color: z.string().trim().max(60).optional(),
  brand: z.string().trim().max(80).optional(),
  locationText: z.string().trim().max(200).optional(),
  areaHint: z.string().trim().max(120).optional(),
  incidentTimeText: z.string().trim().max(120).optional(),
});

const policeDraftSchema = z.object({
  extraContext: z.string().trim().max(1000).optional(),
});

function parseBooleanFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') return val === 'true' || val === '1';
  return false;
}

export function createCasesRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/cases', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const mineOnly = req.query.mine === 'true';
      const typeFilter = req.query.type === 'lost' || req.query.type === 'found' ? req.query.type : null;
      const flaggedOnly = req.query.flagged === 'true';
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

      let cases = await storage.listCases();
      if (mineOnly) {
        cases = cases.filter((c) => c.ownerSessionId === sessionId);
      }
      if (typeFilter) {
        cases = cases.filter((c) => c.type === typeFilter);
      }
      if (flaggedOnly) {
        cases = cases.filter((c) => c.status === 'flagged');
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
      if (!(await enforceQuota(storage, req, res, 'createCase'))) return;
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      const totalImageBytes = files.reduce((sum, f) => sum + f.size, 0);
      if (totalImageBytes > 650 * 1024) {
        res.status(400).json({
          error:
            'Total image payload exceeds 650 KB after compression. Please upload smaller or fewer photos.',
        });
        return;
      }

      const images: ImageAttachment[] = files.map((f) => ({
        id: generateId('img'),
        fileName: f.originalname,
        mimeType: f.mimetype,
        sizeBytes: f.size,
        dataUrl: `data:${f.mimetype};base64,${f.buffer.toString('base64')}`,
      }));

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
      let totalMatchesCreated = 0;
      const now = new Date().toISOString();

      for (let i = 0; i < parsedItems.length; i++) {
        const item = parsedItems[i];
        const caseId = generateId('case');
        const caseCode = generateCaseCode(item.type);

        const record: CaseRecord = {
          id: caseId,
          caseCode,
          type: item.type,
          status: 'reported',
          title: item.title,
          category: item.category,
          description: item.description,
          color: item.color,
          brand: item.brand,
          locationText: item.locationText || 'Unknown / not sure',
          areaHint: item.areaHint,
          incidentTimeText: item.incidentTimeText || 'Approximate / unknown',
          incidentTimestamp: item.incidentTimestamp || '',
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
          createdAt: now,
          updatedAt: now,
        };

        const { saved, matchesCreated } = await coordinateNewCase(storage, record, existingCases);
        existingCases.unshift(saved);
        createdCases.push(saved);
        totalMatchesCreated += matchesCreated;
      }

      res.status(201).json({
        cases: createdCases.map((c) => toPublicCaseView(c, session.sessionId)),
        matchesCreated: totalMatchesCreated,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/cases/:id', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const record = await storage.getCase(req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Case not found.' });
        return;
      }
      if (record.ownerSessionId !== sessionId) {
        res.status(403).json({ error: 'Only the case owner session can update this case.' });
        return;
      }

      const parsed = updateCaseDetailsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update fields.' });
        return;
      }

      // Evidence must not change while a claim is in flight, after allocation, or once closed/flagged.
      if (['verification_pending', 'verified', 'recovered', 'closed', 'flagged'].includes(record.status)) {
        res.status(409).json({
          error: `This case is ${record.status.replace(/_/g, ' ')} and can no longer be edited.`,
        });
        return;
      }

      // Edits go through the same Trust & Safety policy as new reports.
      const mergedForSafety = { ...record, ...parsed.data };
      const safety = assessCaseSafety(
        {
          type: mergedForSafety.type,
          title: mergedForSafety.title,
          description: mergedForSafety.description,
          locationText: mergedForSafety.locationText,
          ownerSessionId: mergedForSafety.ownerSessionId,
        },
        (await storage.listCases()).filter((c) => c.id !== record.id),
      );
      if (safety.flagged && !safety.duplicateOfCaseId) {
        res.status(422).json({ error: safety.flagReason || 'This edit was blocked by Trust & Safety policy.' });
        return;
      }

      Object.assign(record, parsed.data);
      record.updatedAt = new Date().toISOString();
      await storage.saveCase(record);

      const matches = await runMatchingForCase(storage, record);

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: record.id,
        sessionId,
        agent: 'Coordinator',
        action: 'case_updated_and_rematched',
        summary: `Updated ${record.caseCode} details and re-ran autonomous matching (${matches.length} candidate(s)).`,
        timestamp: record.updatedAt,
      });

      res.json({
        case: toPublicCaseView(record, sessionId),
        matchesCreated: matches.length,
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

      // Workflow statuses (match_found, verification_pending, verified, recovered, flagged) are
      // owned by the agents and the claim state machine; owners may only close or reopen a case.
      const target = parsed.data.status;
      if (target !== 'closed' && target !== 'investigating') {
        res.status(403).json({
          error: `Status "${target}" is managed automatically by the verification workflow.`,
        });
        return;
      }
      if (record.status === 'flagged' || record.status === 'recovered') {
        res.status(409).json({ error: `A ${record.status} case cannot be changed manually.` });
        return;
      }
      if (target === 'closed' && (record.status === 'verification_pending' || record.status === 'verified')) {
        res.status(409).json({ error: 'Resolve the active ownership claim before closing this case.' });
        return;
      }
      if (target === 'investigating' && record.status !== 'reported' && record.status !== 'closed' && record.status !== 'investigating') {
        res.status(409).json({ error: `A case in "${record.status}" cannot be reopened manually.` });
        return;
      }

      record.status = target;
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

  router.post('/cases/:id/police-draft', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const record = await storage.getCase(req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Case not found.' });
        return;
      }
      if (record.ownerSessionId !== sessionId) {
        res.status(403).json({ error: 'Only the case owner can generate a complaint draft.' });
        return;
      }

      if (!(await enforceQuota(storage, req, res, 'policeDraft'))) return;
      const parsed = policeDraftSchema.safeParse(req.body || {});
      const draft = await generatePoliceComplaintDraft(
        record,
        parsed.success ? parsed.data.extraContext : undefined,
      );

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: record.id,
        sessionId,
        agent: 'AuthorityAgent',
        action: 'complaint_draft_prepared',
        summary: `Prepared incident complaint draft (${draft.source}) for ${record.caseCode}.`,
        timestamp: new Date().toISOString(),
      });

      res.json({ draft });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
