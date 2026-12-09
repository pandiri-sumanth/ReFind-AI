import type {
  AgentTimelineEvent,
  CaseRecord,
  ClaimRecord,
  MatchRecord,
  NotificationRecord,
  SessionRecord,
} from '../../shared/types.js';

/**
 * Atomic read-modify-write callback. It must be pure (it may be re-run on transaction retry).
 * Return `next` to persist a new version, or omit it to leave the record untouched.
 */
export type Mutation<R, T> = (current: R) => { next?: R; result: T };

export interface StorageAdapter {
  readonly mode: 'local' | 'firestore';
  init(): Promise<void>;

  // Sessions
  getSession(sessionId: string): Promise<SessionRecord | null>;
  getSessionByRecoveryHandle(handle: string): Promise<SessionRecord | null>;
  saveSession(session: SessionRecord): Promise<SessionRecord>;

  // Cases
  listCases(): Promise<CaseRecord[]>;
  getCase(caseId: string): Promise<CaseRecord | null>;
  saveCase(record: CaseRecord): Promise<CaseRecord>;
  /** Atomic compare-and-set style update. Returns null when the case does not exist. */
  mutateCase<T>(caseId: string, fn: Mutation<CaseRecord, T>): Promise<T | null>;

  // Matches
  listMatches(): Promise<MatchRecord[]>;
  listMatchesForCase(caseId: string): Promise<MatchRecord[]>;
  getMatch(matchId: string): Promise<MatchRecord | null>;
  saveMatch(match: MatchRecord): Promise<MatchRecord>;
  /** Creates the match only if its id does not exist yet. Returns false when it already existed. */
  createMatchIfAbsent(match: MatchRecord): Promise<boolean>;

  // Claims
  listClaims(): Promise<ClaimRecord[]>;
  getClaim(claimId: string): Promise<ClaimRecord | null>;
  saveClaim(claim: ClaimRecord): Promise<ClaimRecord>;
  /** Creates the claim only if its id does not exist yet. Returns false when it already existed. */
  createClaimIfAbsent(claim: ClaimRecord): Promise<boolean>;
  /** Atomic update (Firestore transaction / single-tick in-memory). Returns null if missing. */
  mutateClaim<T>(claimId: string, fn: Mutation<ClaimRecord, T>): Promise<T | null>;

  // Notifications
  listNotifications(sessionId: string): Promise<NotificationRecord[]>;
  saveNotification(notification: NotificationRecord): Promise<NotificationRecord>;
  markNotificationRead(sessionId: string, notificationId: string): Promise<boolean>;

  // Agent Timeline
  listTimelineEvents(caseId?: string): Promise<AgentTimelineEvent[]>;
  addTimelineEvent(event: AgentTimelineEvent): Promise<AgentTimelineEvent>;

  // Persistent fixed-window quota (shared across serverless instances in Firestore mode)
  consumeQuota(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean }>;
}
