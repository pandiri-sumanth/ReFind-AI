import type { CaseRecord, ImageAttachment } from '../../shared/types.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateId } from '../utils/crypto.js';
import { runMatchingForCase } from './matchingAgent.js';
import { assessCaseSafety, notifyUser } from './trustSafetyAgent.js';
import { analyzeItemImage } from './visionAgent.js';

/**
 * Central Workflow Coordinator orchestrating Vision, Trust & Safety, Persistence,
 * Notification, and Autonomous Matching for newly created cases.
 */
export async function coordinateNewCase(
  storage: StorageAdapter,
  record: CaseRecord,
  existingCases: CaseRecord[],
): Promise<{ saved: CaseRecord; matchesCreated: number }> {
  const now = new Date().toISOString();

  // 1. Vision Agent on uploaded images (if any)
  if (record.images.length > 0) {
    const analyzedImages: ImageAttachment[] = [];
    for (const img of record.images) {
      const vision = await analyzeItemImage(img);
      analyzedImages.push({ ...img, visionAnalysis: vision });
      if (vision.source === 'gemini') {
        if (!record.color && vision.primaryColors[0]) {
          record.color = vision.primaryColors[0];
        }
        if (!record.brand && vision.brand) {
          record.brand = vision.brand;
        }
        if (record.category === 'other' && vision.category !== 'other') {
          record.category = vision.category;
        }
      }
    }
    record.images = analyzedImages;

    await storage.addTimelineEvent({
      id: generateId('evt'),
      caseId: record.id,
      sessionId: record.ownerSessionId,
      agent: 'VisionAgent',
      action: 'case_images_processed',
      summary: `Processed ${analyzedImages.length} image(s) for ${record.caseCode} (${analyzedImages[0]?.visionAnalysis?.source || 'unavailable'}).`,
      timestamp: now,
    });
  }

  // 2. Trust & Safety Agent checks
  const safety = assessCaseSafety(
    {
      type: record.type,
      title: record.title,
      description: record.description,
      locationText: record.locationText,
      ownerSessionId: record.ownerSessionId,
    },
    existingCases,
  );

  if (safety.flagged) {
    record.status = 'flagged';
    record.flagReason = safety.flagReason;
    record.duplicateOfCaseId = safety.duplicateOfCaseId;
  }

  // 3. Persist case
  await storage.saveCase(record);

  await storage.addTimelineEvent({
    id: generateId('evt'),
    caseId: record.id,
    sessionId: record.ownerSessionId,
    agent: safety.flagged ? 'TrustSafetyAgent' : 'ReportingAgent',
    action: safety.flagged ? 'case_flagged_for_review' : 'case_registered',
    summary: safety.flagged
      ? `${record.caseCode} flagged: ${safety.flagReason}`
      : `${record.caseCode} (${record.type}: ${record.title}) registered.`,
    timestamp: now,
  });

  await notifyUser(storage, {
    sessionId: record.ownerSessionId,
    caseId: record.id,
    kind: safety.flagged ? 'safety_alert' : 'case_created',
    title: safety.flagged
      ? `Review notice for ${record.caseCode}`
      : `Case ${record.caseCode} registered`,
    message: safety.flagged
      ? safety.flagReason || 'This case was queued for Trust & Safety review.'
      : `Your ${record.type} report for "${record.title}" is active. Keep Case Code ${record.caseCode}.`,
  });

  // 4. Autonomous Matching Agent
  let matchesCreated = 0;
  if (!safety.flagged) {
    const matches = await runMatchingForCase(storage, record);
    matchesCreated = matches.length;
  }

  return { saved: record, matchesCreated };
}
