import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AgentTimelineEvent,
  CaseRecord,
  ClaimRecord,
  MatchRecord,
  NotificationRecord,
  SessionRecord,
} from '../../shared/types.js';
import type { StorageAdapter } from './interface.js';
import { buildDemoSeedData } from './seed.js';

interface LocalStoreData {
  sessions: Record<string, SessionRecord>;
  cases: Record<string, CaseRecord>;
  matches: Record<string, MatchRecord>;
  claims: Record<string, ClaimRecord>;
  notifications: Record<string, NotificationRecord>;
  timeline: AgentTimelineEvent[];
}

export class LocalStore implements StorageAdapter {
  readonly mode = 'local' as const;
  private readonly filePath: string;
  private readonly seedDemo: boolean;
  private data: LocalStoreData = {
    sessions: {},
    cases: {},
    matches: {},
    claims: {},
    notifications: {},
    timeline: [],
  };
  private initialized = false;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir: string, options?: { seedDemo?: boolean; inMemoryOnly?: boolean }) {
    this.filePath = options?.inMemoryOnly ? '' : path.join(dataDir, 'store.json');
    this.seedDemo = options?.seedDemo ?? false;
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    if (this.filePath) {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      try {
        const raw = await fs.readFile(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
        this.data = {
          sessions: parsed.sessions || {},
          cases: parsed.cases || {},
          matches: parsed.matches || {},
          claims: parsed.claims || {},
          notifications: parsed.notifications || {},
          timeline: parsed.timeline || [],
        };
      } catch {
        // Fresh store
      }
    }

    if (this.seedDemo && Object.keys(this.data.cases).length === 0) {
      const seed = buildDemoSeedData();
      for (const c of seed.cases) {
        this.data.cases[c.id] = c;
      }
      this.data.timeline.push(...seed.timeline);
      await this.persist();
    }

    this.initialized = true;
  }

  private async persist(): Promise<void> {
    if (!this.filePath) return;
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writeQueue = this.writeQueue.then(() => fs.writeFile(this.filePath, snapshot, 'utf8'));
    await this.writeQueue;
  }

  async getSession(sessionId: string): Promise<SessionRecord | null> {
    return this.data.sessions[sessionId] || null;
  }

  async getSessionByRecoveryHandle(handle: string): Promise<SessionRecord | null> {
    const normalized = handle.trim().toLowerCase();
    return (
      Object.values(this.data.sessions).find(
        (s) => s.recoveryHandle && s.recoveryHandle.toLowerCase() === normalized,
      ) || null
    );
  }

  async saveSession(session: SessionRecord): Promise<SessionRecord> {
    this.data.sessions[session.sessionId] = session;
    await this.persist();
    return session;
  }

  async listCases(): Promise<CaseRecord[]> {
    return Object.values(this.data.cases).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async getCase(caseId: string): Promise<CaseRecord | null> {
    return (
      this.data.cases[caseId] ||
      Object.values(this.data.cases).find((c) => c.caseCode === caseId) ||
      null
    );
  }

  async saveCase(record: CaseRecord): Promise<CaseRecord> {
    this.data.cases[record.id] = record;
    await this.persist();
    return record;
  }

  async listMatches(): Promise<MatchRecord[]> {
    return Object.values(this.data.matches).sort((a, b) => b.score - a.score);
  }

  async getMatch(matchId: string): Promise<MatchRecord | null> {
    return this.data.matches[matchId] || null;
  }

  async saveMatch(match: MatchRecord): Promise<MatchRecord> {
    this.data.matches[match.id] = match;
    await this.persist();
    return match;
  }

  async listClaims(): Promise<ClaimRecord[]> {
    return Object.values(this.data.claims).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async getClaim(claimId: string): Promise<ClaimRecord | null> {
    return this.data.claims[claimId] || null;
  }

  async saveClaim(claim: ClaimRecord): Promise<ClaimRecord> {
    this.data.claims[claim.id] = claim;
    await this.persist();
    return claim;
  }

  async listNotifications(sessionId: string): Promise<NotificationRecord[]> {
    return Object.values(this.data.notifications)
      .filter((n) => n.sessionId === sessionId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async saveNotification(notification: NotificationRecord): Promise<NotificationRecord> {
    this.data.notifications[notification.id] = notification;
    await this.persist();
    return notification;
  }

  async markNotificationRead(sessionId: string, notificationId: string): Promise<boolean> {
    const existing = this.data.notifications[notificationId];
    if (!existing || existing.sessionId !== sessionId) return false;
    existing.read = true;
    await this.persist();
    return true;
  }

  async listTimelineEvents(caseId?: string): Promise<AgentTimelineEvent[]> {
    const events = caseId
      ? this.data.timeline.filter((e) => e.caseId === caseId)
      : this.data.timeline;
    return [...events].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }

  async addTimelineEvent(event: AgentTimelineEvent): Promise<AgentTimelineEvent> {
    this.data.timeline.push(event);
    if (this.data.timeline.length > 500) {
      this.data.timeline = this.data.timeline.slice(-500);
    }
    await this.persist();
    return event;
  }
}
