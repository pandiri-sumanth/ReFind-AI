import { Firestore } from '@google-cloud/firestore';
import type {
  AgentTimelineEvent,
  CaseRecord,
  ClaimRecord,
  MatchRecord,
  NotificationRecord,
  SessionRecord,
} from '../../shared/types.js';
import type { Mutation, StorageAdapter } from './interface.js';

export interface FirestoreOptions {
  serviceAccountJson?: string;
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
  databaseId?: string;
}

function parseServiceAccount(raw: string): {
  project_id?: string;
  client_email?: string;
  private_key?: string;
} | null {
  if (!raw) return null;
  try {
    const jsonText = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    return JSON.parse(jsonText);
  } catch (err) {
    console.error('[firestore] Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:', err);
    return null;
  }
}

export class FirestoreStore implements StorageAdapter {
  readonly mode = 'firestore' as const;
  private readonly db: Firestore;

  constructor(options: FirestoreOptions = {}) {
    const parsedSa = options.serviceAccountJson ? parseServiceAccount(options.serviceAccountJson) : null;
    const projectId = parsedSa?.project_id || options.projectId;
    const clientEmail = parsedSa?.client_email || options.clientEmail;
    const privateKey = parsedSa?.private_key || options.privateKey;

    this.db = new Firestore({
      ...(projectId ? { projectId } : {}),
      ...(clientEmail && privateKey
        ? { credentials: { client_email: clientEmail, private_key: privateKey } }
        : {}),
      ...(options.databaseId && options.databaseId !== '(default)'
        ? { databaseId: options.databaseId }
        : {}),
      ignoreUndefinedProperties: true,
    });
  }

  async init(): Promise<void> {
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

  async mutateCase<T>(caseId: string, fn: Mutation<CaseRecord, T>): Promise<T | null> {
    const ref = this.db.collection('rf_cases').doc(caseId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const { next, result } = fn(snap.data() as CaseRecord);
      if (next) tx.set(ref, next);
      return result;
    });
  }

  async listMatchesForCase(caseId: string): Promise<MatchRecord[]> {
    const col = this.db.collection('rf_matches');
    const [asLost, asFound] = await Promise.all([
      col.where('lostCaseId', '==', caseId).limit(100).get(),
      col.where('foundCaseId', '==', caseId).limit(100).get(),
    ]);
    const byId = new Map<string, MatchRecord>();
    for (const d of [...asLost.docs, ...asFound.docs]) byId.set(d.id, d.data() as MatchRecord);
    return [...byId.values()];
  }

  async createMatchIfAbsent(match: MatchRecord): Promise<boolean> {
    try {
      await this.db.collection('rf_matches').doc(match.id).create(match);
      return true;
    } catch (err) {
      if ((err as { code?: number }).code === 6 /* ALREADY_EXISTS */) return false;
      throw err;
    }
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

  async createClaimIfAbsent(claim: ClaimRecord): Promise<boolean> {
    try {
      await this.db.collection('rf_claims').doc(claim.id).create(claim);
      return true;
    } catch (err) {
      if ((err as { code?: number }).code === 6 /* ALREADY_EXISTS */) return false;
      throw err;
    }
  }

  async mutateClaim<T>(claimId: string, fn: Mutation<ClaimRecord, T>): Promise<T | null> {
    const ref = this.db.collection('rf_claims').doc(claimId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const { next, result } = fn(snap.data() as ClaimRecord);
      if (next) tx.set(ref, next);
      return result;
    });
  }

  async consumeQuota(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean }> {
    const windowStart = Math.floor(Date.now() / windowMs);
    const safeKey = key.replace(/[^a-zA-Z0-9_:.-]/g, '_').slice(0, 200);
    const ref = this.db.collection('rf_quotas').doc(`${safeKey}:${windowStart}`);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const count = snap.exists ? ((snap.data() as { count: number }).count ?? 0) : 0;
      if (count >= limit) return { allowed: false };
      tx.set(ref, { count: count + 1, expiresAt: new Date((windowStart + 2) * windowMs) });
      return { allowed: true };
    });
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
