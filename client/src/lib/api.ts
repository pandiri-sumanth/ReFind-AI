import type {
  AgentTimelineEvent,
  PublicClaimView,
  HealthResponse,
  MatchRecord,
  NotificationRecord,
  PublicCaseView,
  PublicSessionView,
  VisionAnalysis,
} from '@shared/types';

export interface AssistantResponse {
  reply: string;
  detectedLanguage: string;
  intent: string;
  urgency: string;
  knownInformation: string[];
  missingInformation: string[];
  followUpQuestions: string[];
  safetyAlerts: string[];
  recommendedActions: Array<{
    label: string;
    actionType:
      | 'create_lost'
      | 'create_found'
      | 'open_authority'
      | 'open_access'
      | 'open_cases'
      | 'open_investigations';
  }>;
  draftItems: Array<{
    type: 'lost' | 'found';
    title: string;
    category: string;
    color: string;
    brand: string;
    description: string;
    locationText: string;
    incidentTimeText: string;
    isSuspectedTheft: boolean;
  }>;
  visionAnalysis?: VisionAnalysis;
  source: 'gemini' | 'deterministic_fallback';
}

export interface EnrichedMatch {
  match: MatchRecord;
  lostCase: PublicCaseView;
  foundCase: PublicCaseView;
  claim: PublicClaimView | null;
  /** Similarity is not proof of ownership. */
  scoreDisclaimer?: string;
}

export interface PoliceComplaintDraft {
  subject: string;
  draftText: string;
  checklist: string[];
  source: 'gemini' | 'template';
}

const TOKEN_STORAGE_KEY = 'refind_session_token';

function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init?.headers);
  if (token) {
    headers.set('x-session-token', token);
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getHealth(): Promise<HealthResponse> {
    return request<HealthResponse>('/api/health');
  },

  async getSession(): Promise<{ session: PublicSessionView; sessionToken?: string }> {
    const res = await request<{ session: PublicSessionView; sessionToken?: string }>('/api/session');
    if (res.sessionToken) setStoredToken(res.sessionToken);
    return res;
  },

  setRecoveryCredential(payload: {
    recoveryHandle: string;
    recoveryPassphrase: string;
    displayName?: string;
  }): Promise<{ session: PublicSessionView; message: string }> {
    return request('/api/session/recovery-credential', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async recoverSession(payload: {
    recoveryHandle: string;
    recoveryPassphrase: string;
  }): Promise<{ session: PublicSessionView; sessionToken?: string; message: string }> {
    const res = await request<{
      session: PublicSessionView;
      sessionToken?: string;
      message: string;
    }>('/api/session/recover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.sessionToken) setStoredToken(res.sessionToken);
    return res;
  },

  assistantChat(payload: {
    message: string;
    language?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    image?: File | null;
  }): Promise<AssistantResponse> {
    const fd = new FormData();
    fd.set('message', payload.message);
    if (payload.language) fd.set('language', payload.language);
    if (payload.history) fd.set('history', JSON.stringify(payload.history));
    if (payload.image) fd.set('image', payload.image);
    return request<AssistantResponse>('/api/assistant/chat', {
      method: 'POST',
      body: fd,
    });
  },

  listCases(params?: {
    mine?: boolean;
    type?: 'lost' | 'found';
    q?: string;
  }): Promise<{ cases: PublicCaseView[] }> {
    const qs = new URLSearchParams();
    if (params?.mine) qs.set('mine', 'true');
    if (params?.type) qs.set('type', params.type);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ cases: PublicCaseView[] }>(`/api/cases${suffix}`);
  },

  createCase(formData: FormData): Promise<{ cases: PublicCaseView[]; matchesCreated?: number }> {
    return request<{ cases: PublicCaseView[]; matchesCreated?: number }>('/api/cases', {
      method: 'POST',
      body: formData,
    });
  },

  createBatchCases(
    items: Array<Record<string, unknown>>,
  ): Promise<{ cases: PublicCaseView[]; matchesCreated?: number }> {
    return request<{ cases: PublicCaseView[]; matchesCreated?: number }>('/api/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
  },

  generatePoliceDraft(
    caseId: string,
    extraContext?: string,
  ): Promise<{ draft: PoliceComplaintDraft }> {
    return request<{ draft: PoliceComplaintDraft }>(
      `/api/cases/${encodeURIComponent(caseId)}/police-draft`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extraContext }),
      },
    );
  },

  listMatches(): Promise<{ matches: EnrichedMatch[] }> {
    return request<{ matches: EnrichedMatch[] }>('/api/matches');
  },

  runMatchingSweep(): Promise<{ ok: boolean; activeCases: number }> {
    return request<{ ok: boolean; activeCases: number }>('/api/matches/run', { method: 'POST' });
  },

  startClaim(matchId: string): Promise<{ claim: PublicClaimView }> {
    return request(`/api/matches/${encodeURIComponent(matchId)}/claim`, { method: 'POST' });
  },

  submitClaimAnswers(
    claimId: string,
    answers: string[],
  ): Promise<{ claim: PublicClaimView }> {
    return request(`/api/claims/${encodeURIComponent(claimId)}/submit-answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    });
  },

  decideClaim(
    claimId: string,
    decision: 'approved' | 'rejected',
    reviewerNote?: string,
  ): Promise<{ claim: PublicClaimView }> {
    return request(`/api/claims/${encodeURIComponent(claimId)}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, reviewerNote }),
    });
  },

  getHandoverCode(claimId: string): Promise<{ handoverCode: string; expiresAt?: string }> {
    return request(`/api/claims/${encodeURIComponent(claimId)}/handover-code`);
  },

  completeHandover(
    claimId: string,
    code: string,
  ): Promise<{ ok: boolean; claim: PublicClaimView }> {
    return request(`/api/claims/${encodeURIComponent(claimId)}/complete-handover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
  },

  listNotifications(): Promise<{ notifications: NotificationRecord[]; unreadCount: number }> {
    return request<{ notifications: NotificationRecord[]; unreadCount: number }>('/api/notifications');
  },

  markNotificationRead(id: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    });
  },

  listTimeline(caseId?: string): Promise<{ events: AgentTimelineEvent[] }> {
    const qs = caseId ? `?caseId=${encodeURIComponent(caseId)}` : '';
    return request<{ events: AgentTimelineEvent[] }>(`/api/timeline${qs}`);
  },
};
