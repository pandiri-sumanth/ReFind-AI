import type {
  AgentTimelineEvent,
  CaseRecord,
  ClaimRecord,
  MatchRecord,
  NotificationRecord,
  SessionRecord,
} from '../../shared/types.js';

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

  // Matches
  listMatches(): Promise<MatchRecord[]>;
  getMatch(matchId: string): Promise<MatchRecord | null>;
  saveMatch(match: MatchRecord): Promise<MatchRecord>;

  // Claims
  listClaims(): Promise<ClaimRecord[]>;
  getClaim(claimId: string): Promise<ClaimRecord | null>;
  saveClaim(claim: ClaimRecord): Promise<ClaimRecord>;

  // Notifications
  listNotifications(sessionId: string): Promise<NotificationRecord[]>;
  saveNotification(notification: NotificationRecord): Promise<NotificationRecord>;
  markNotificationRead(sessionId: string, notificationId: string): Promise<boolean>;

  // Agent Timeline
  listTimelineEvents(caseId?: string): Promise<AgentTimelineEvent[]>;
  addTimelineEvent(event: AgentTimelineEvent): Promise<AgentTimelineEvent>;
}
