import type { CaseRecord, NotificationRecord } from '../../shared/types.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateId } from '../utils/crypto.js';

export async function notifyUser(
  storage: StorageAdapter,
  input: Omit<NotificationRecord, 'id' | 'read' | 'createdAt'>,
): Promise<NotificationRecord> {
  const notification: NotificationRecord = {
    id: generateId('notif'),
    read: false,
    createdAt: new Date().toISOString(),
    ...input,
  };
  return storage.saveNotification(notification);
}

export interface SafetyAssessment {
  flagged: boolean;
  flagReason?: string;
  duplicateOfCaseId?: string;
  warnings: string[];
}

/**
 * Deterministic Trust & Safety checks.
 * Policy: NEVER flag missing location, missing timestamp, or missing photo as fraud.
 */
export function assessCaseSafety(
  candidate: {
    type: 'lost' | 'found';
    title: string;
    description: string;
    locationText: string;
    ownerSessionId: string;
  },
  existingCases: CaseRecord[],
): SafetyAssessment {
  const warnings: string[] = [];
  const combinedText = `${candidate.title} ${candidate.description}`.toLowerCase();

  // 1. Extortion / ransom / payment solicitation detection
  const extortionPattern =
    /\b(pay me|send money|transfer|upi|ransom|reward required|cash first|crypto)\b/i;
  if (extortionPattern.test(combinedText)) {
    return {
      flagged: true,
      flagReason:
        'Report mentions payment or money transfer terms and was queued for Trust & Safety review.',
      warnings: ['ReFind AI prohibits demanding payment to return lost belongings.'],
    };
  }

  // 2. Duplicate submission check within 12 hours by same session
  const normTitle = candidate.title.trim().toLowerCase();
  const normLoc = candidate.locationText.trim().toLowerCase();
  const twelveHoursMs = 12 * 3600 * 1000;
  const now = Date.now();

  const duplicate = existingCases.find((c) => {
    if (c.ownerSessionId !== candidate.ownerSessionId) return false;
    if (c.type !== candidate.type) return false;
    if (now - new Date(c.createdAt).getTime() > twelveHoursMs) return false;
    return (
      c.title.trim().toLowerCase() === normTitle &&
      c.locationText.trim().toLowerCase() === normLoc
    );
  });

  if (duplicate) {
    return {
      flagged: true,
      duplicateOfCaseId: duplicate.id,
      flagReason: `Possible duplicate of ${duplicate.caseCode} submitted recently.`,
      warnings,
    };
  }

  // 3. Spam / gibberish check (only if title has almost no alphanumeric content)
  const alnumCount = candidate.title.replace(/[^a-zA-Z0-9]/g, '').length;
  if (alnumCount < 2) {
    return {
      flagged: true,
      flagReason: 'Item title appears incomplete or non-descriptive; queued for review.',
      warnings,
    };
  }

  return { flagged: false, warnings };
}
