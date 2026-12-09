import type { CaseRecord, PublicCaseView } from '../../shared/types.js';

/**
 * Strips private ownership evidence and internal session IDs unless the requester owns the case.
 */
export function toPublicCaseView(
  record: CaseRecord,
  requesterSessionId?: string,
): PublicCaseView {
  const isMine = Boolean(requesterSessionId && record.ownerSessionId === requesterSessionId);
  return {
    id: record.id,
    caseCode: record.caseCode,
    type: record.type,
    status: record.status,
    title: record.title,
    category: record.category,
    description: record.description,
    color: record.color,
    brand: record.brand,
    locationText: record.locationText,
    areaHint: record.areaHint,
    incidentTimeText: record.incidentTimeText,
    incidentTimestamp: record.incidentTimestamp,
    urgency: record.urgency,
    isSuspectedTheft: record.isSuspectedTheft,
    // Third-party personal names are visible to the reporting owner only.
    ...(isMine && record.assistedForName ? { assistedForName: record.assistedForName } : {}),
    institutionalTag: record.institutionalTag,
    images: record.images,
    hasPrivateEvidence: Boolean(record.privateEvidence && record.privateEvidence.trim().length > 0),
    ...(isMine && record.privateEvidence ? { privateEvidencePreview: record.privateEvidence } : {}),
    isMine,
    reporterLabel:
      !isMine && record.assistedForName ? 'Assisted report' : record.reporterLabel,
    flagReason: record.flagReason,
    duplicateOfCaseId: record.duplicateOfCaseId,
    isDemoSeed: record.isDemoSeed,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}
