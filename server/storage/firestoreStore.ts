import { Firestore } from '@google-cloud/firestore';
import type {
  AgentTimelineEvent,
  CaseRecord,
  ClaimRecord,
  MatchRecord,
  NotificationRecord,
  SessionRecord,
} from '../../shared/types.js';
import type { StorageAdapter } from './interface.js';

export class FirestoreStore implements StorageAdapter {
  readonly mode = 'firestore' as const;
  private readonly db: Firestore;

  constructor(projectId?: string, databaseId?: string) {
    this.db = new Firestore({
      ...(projectId ? { projectId } : {}),
      ...(databaseId && databaseId !== '(default)' ? { databaseId } : {}),
      ignoreUndefinedProperties: true,
    });
  }

  async init(): Promise<void> {
    // Lightweight connectivity check without seeding synthetic demo data into production Firestore
    await this.db.listCollections();
  }

  async getSession(sessionId: string): Promise<SessionRecord | null> {
    const snap = await this.db.collection('rf_sessions').doc(sessionId).get();
    return snap.exists ? (snap.data() as SessionRecord) : null;
  }

  async getSessionByRecoveryHandle(handle: string): Promise<SessionRecord | null> {
    const normalized = handle.trim().toLowerCase();
    const snap = await this.db
      .collection('rf_sessions')
      .where('recoveryHandleNormalized', '==', normalized)
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as SessionRecord;
  }

  async saveSession(session: SessionRecord): Promise<SessionRecord> {
    const payload = {
      ...session,
      ...(session.recoveryHandle
        ? { recoveryHandleNormalized: session.recoveryHandle.trim().toLowerCase() }
        : {}),
    };
    await this.db.collection('rf_sessions').doc(session.sessionId).set(payload);
    return session;
  }

  async listCases(): Promise<CaseRecord[]> {
    const snap = await this.db.collection('rf_cases').orderBy('createdAt', 'desc').limit(200).get();
    return snap.docs.map((d) => d.data() as CaseRecord);
  }

  async getCase(caseId: string): Promise<CaseRecord | null> {
    const direct = await this.db.collection('rf_cases').doc(caseId).get();
    if (direct.exists) return direct.data() as CaseRecord;
    const byCode = await this.db.collection('rf_cases').where('caseCode', '==', caseId).limit(1).get();
    return byCode.empty ? null : (byCode.docs[0].data() as CaseRecord);
  }

  async saveCase(record: CaseRecord): Promise<CaseRecord> {
    await this.db.collection('rf_cases').doc(record.id).set(record);
    return record;
  }

  async listMatches(): Promise<MatchRecord[]> {
    const snap = await this.db.collection('rf_matches').orderBy('score', 'desc').limit(200).get();
    return snap.docs.map((d) => d.data() as MatchRecord);
  }

  async getMatch(matchId: string): Promise<MatchRecord | null> {
    const snap = await this.db.collection('rf_matches').doc(matchId).get();
    return snap.exists ? (snap.data() as MatchRecord) : null;
  }

  async saveMatch(match: MatchRecord): Promise<MatchRecord> {
    await this.db.collection('rf_matches').doc(match.id).set(match);
    return match;
  }

  async listClaims(): Promise<ClaimRecord[]> {
    const snap = await this.db.collection('rf_claims').orderBy('createdAt', 'desc').limit(200).get();
    return snap.docs.map((d) => d.data() as ClaimRecord);
  }

  async getClaim(claimId: string): Promise<ClaimRecord | null> {
    const snap = await this.db.collection('rf_claims').doc(claimId).get();
    return snap.exists ? (snap.data() as ClaimRecord) : null;
  }

  async saveClaim(claim: ClaimRecord): Promise<ClaimRecord> {
    await this.db.collection('rf_claims').doc(claim.id).set(claim);
    return claim;
  }

  async listNotifications(sessionId: string): Promise<NotificationRecord[]> {
    const snap = await this.db
      .collection('rf_notifications')
      .where('sessionId', '==', sessionId)
      .limit(100)
      .get();
    return snap.docs
      .map((d) => d.data() as NotificationRecord)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async saveNotification(notification: NotificationRecord): Promise<NotificationRecord> {
    await this.db.collection('rf_notifications').doc(notification.id).set(notification);
    return notification;
  }

  async markNotificationRead(sessionId: string, notificationId: string): Promise<boolean> {
    const ref = this.db.collection('rf_notifications').doc(notificationId);
    const snap = await ref.get();
    if (!snap.exists) return false;
    const data = snap.data() as NotificationRecord;
    if (data.sessionId !== sessionId) return false;
    await ref.update({ read: true });
    return true;
  }

  async listTimelineEvents(caseId?: string): Promise<AgentTimelineEvent[]> {
    const base = this.db.collection('rf_timeline');
    const snap = caseId
      ? await base.where('caseId', '==', caseId).limit(100).get()
      : await base.orderBy('timestamp', 'desc').limit(150).get();
    return snap.docs
      .map((d) => d.data() as AgentTimelineEvent)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  async addTimelineEvent(event: AgentTimelineEvent): Promise<AgentTimelineEvent> {
    await this.db.collection('rf_timeline').doc(event.id).set(event);
    return event;
  }
}
