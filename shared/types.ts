export type CaseType = 'lost' | 'found';

export type CaseStatus =
  | 'reported'
  | 'investigating'
  | 'match_found'
  | 'verification_pending'
  | 'verified'
  | 'recovered'
  | 'closed'
  | 'flagged';

export type UrgencyLevel = 'low' | 'medium' | 'high' | 'critical';

export type ItemCategory =
  | 'phone'
  | 'electronics'
  | 'wallet_ids'
  | 'keys'
  | 'bags'
  | 'jewelry_watches'
  | 'documents'
  | 'clothing'
  | 'accessories'
  | 'other';

export interface VisionAnalysis {
  summary: string;
  category: ItemCategory;
  brand?: string;
  primaryColors: string[];
  distinctiveFeatures: string[];
  condition?: string;
  confidence: number;
  analyzedAt: string;
  source: 'gemini' | 'unavailable';
}

export interface ImageAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl?: string;
  visionAnalysis?: VisionAnalysis;
}

export interface CaseRecord {
  id: string;
  caseCode: string;
  type: CaseType;
  status: CaseStatus;
  title: string;
  category: ItemCategory;
  description: string;
  color: string;
  brand: string;
  locationText: string;
  areaHint: string;
  incidentTimeText: string;
  incidentTimestamp: string;
  urgency: UrgencyLevel;
  isSuspectedTheft: boolean;
  assistedForName?: string;
  institutionalTag?: string;
  images: ImageAttachment[];
  /** Strictly server-side private ownership detail; never returned to non-owners. */
  privateEvidence?: string;
  ownerSessionId: string;
  reporterLabel: string;
  flagReason?: string;
  duplicateOfCaseId?: string;
  isDemoSeed?: boolean;
  /** Server-side only: claim currently holding this found item (prevents double allocation). */
  allocatedClaimId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCaseView {
  id: string;
  caseCode: string;
  type: CaseType;
  status: CaseStatus;
  title: string;
  category: ItemCategory;
  description: string;
  color: string;
  brand: string;
  locationText: string;
  areaHint: string;
  incidentTimeText: string;
  incidentTimestamp: string;
  urgency: UrgencyLevel;
  isSuspectedTheft: boolean;
  assistedForName?: string;
  institutionalTag?: string;
  images: ImageAttachment[];
  hasPrivateEvidence: boolean;
  /** Only populated when the requester owns the case session. */
  privateEvidencePreview?: string;
  isMine: boolean;
  reporterLabel: string;
  flagReason?: string;
  duplicateOfCaseId?: string;
  isDemoSeed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRecord {
  sessionId: string;
  mode: 'guest' | 'recovered' | 'institutional';
  displayName: string;
  recoveryHandle?: string;
  recoverySecretHash?: string;
  recoverySecretSalt?: string;
  createdAt: string;
  lastActiveAt: string;
}

export interface PublicSessionView {
  sessionId: string;
  mode: 'guest' | 'recovered' | 'institutional';
  displayName: string;
  hasRecoveryCredential: boolean;
  recoveryHandle?: string;
  createdAt: string;
}

export interface AgentTimelineEvent {
  id: string;
  caseId?: string;
  sessionId?: string;
  agent:
    | 'Coordinator'
    | 'ConversationAgent'
    | 'ReportingAgent'
    | 'VisionAgent'
    | 'MatchingAgent'
    | 'VerificationAgent'
    | 'TrustSafetyAgent'
    | 'AuthorityAgent'
    | 'NotificationAgent'
    | 'RecoveryAgent';
  action: string;
  summary: string;
  details?: Record<string, unknown>;
  timestamp: string;
}

export interface MatchScoreBreakdown {
  descriptionScore: number;
  categoryScore: number;
  colorBrandScore: number;
  locationScore: number;
  timeScore: number;
  visionScore: number;
  aiSemanticScore: number;
}

export interface MatchRecord {
  id: string;
  lostCaseId: string;
  foundCaseId: string;
  score: number;
  confidenceLabel: 'high' | 'medium' | 'low';
  breakdown: MatchScoreBreakdown;
  explanation: string[];
  discrepancies?: string[];
  aiReasoning?: string;
  /** Hash of the inputs last scored; lets us skip repeated Gemini calls for unchanged pairs. */
  inputHash?: string;
  aiRefined?: boolean;
  status: 'potential' | 'verification_requested' | 'verified' | 'rejected' | 'recovered';
  createdAt: string;
  updatedAt: string;
}

export interface ClaimRecord {
  id: string;
  matchId: string;
  lostCaseId: string;
  foundCaseId: string;
  claimantSessionId: string;
  questions: string[];
  answers: string[];
  aiAssessment?: {
    alignmentSummary: string;
    confidence: number;
    concerns: string[];
    recommendation: 'needs_human_review' | 'strong_alignment' | 'weak_alignment';
  };
  status: 'questions_pending' | 'awaiting_human_approval' | 'approved' | 'rejected' | 'completed';
  reviewerNote?: string;
  handoverCodeHash?: string;
  /** Server-side only: random nonce from which the claimant's code is derived. */
  handoverNonce?: string;
  handoverCodeHint?: string;
  handoverExpiresAt?: string;
  handoverUsedAt?: string;
  handoverFailedAttempts?: number;
  handoverLockedUntil?: string;
  createdAt: string;
  updatedAt: string;
}

/** Claim as serialized to clients: no code hashes/nonces; AI assessment only for reviewers. */
export type PublicClaimView = Omit<
  ClaimRecord,
  'handoverCodeHash' | 'handoverNonce' | 'handoverFailedAttempts' | 'handoverLockedUntil'
> & {
  isClaimant: boolean;
  canDecide: boolean;
};

export interface NotificationRecord {
  id: string;
  sessionId: string;
  caseId?: string;
  matchId?: string;
  claimId?: string;
  kind: 'case_created' | 'match_found' | 'verification_needed' | 'claim_update' | 'safety_alert' | 'recovery_ready';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  version: string;
  environment: string;
  storageMode: 'local' | 'firestore';
  geminiConfigured: boolean;
  geminiModel: string;
  timestamp: string;
}
