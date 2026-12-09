import type {
  AgentTimelineEvent,
  HealthResponse,
  NotificationRecord,
  PublicCaseView,
  PublicSessionView,
} from '@shared/types';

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

  async newGuestSession(): Promise<{ session: PublicSessionView; sessionToken?: string }> {
    const res = await request<{ session: PublicSessionView; sessionToken?: string }>(
      '/api/session/new-guest',
      { method: 'POST' },
    );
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

  createCase(formData: FormData): Promise<{ cases: PublicCaseView[] }> {
    return request<{ cases: PublicCaseView[] }>('/api/cases', {
      method: 'POST',
      body: formData,
    });
  },

  createBatchCases(items: Array<Record<string, unknown>>): Promise<{ cases: PublicCaseView[] }> {
    return request<{ cases: PublicCaseView[] }>('/api/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
  },

  updateCaseStatus(caseId: string, status: string): Promise<{ case: PublicCaseView }> {
    return request<{ case: PublicCaseView }>(`/api/cases/${encodeURIComponent(caseId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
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
