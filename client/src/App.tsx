import React, { useCallback, useEffect, useState } from 'react';
import type {
  AgentTimelineEvent,
  HealthResponse,
  NotificationRecord,
  PublicCaseView,
  PublicSessionView,
} from '@shared/types';
import { AppShell, type NavPage } from './components/AppShell';
import { api, type EnrichedMatch } from './lib/api';
import { AccessPage } from './pages/AccessPage';
import { AuthorityPage } from './pages/AuthorityPage';
import { CasesPage } from './pages/CasesPage';
import { HomePage } from './pages/HomePage';
import { InvestigationsPage } from './pages/InvestigationsPage';
import { ReportPage } from './pages/ReportPage';

export function App() {
  const [page, setPage] = useState<NavPage>('home');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [session, setSession] = useState<PublicSessionView | null>(null);
  const [cases, setCases] = useState<PublicCaseView[]>([]);
  const [matches, setMatches] = useState<EnrichedMatch[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [timeline, setTimeline] = useState<AgentTimelineEvent[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [draftText, setDraftText] = useState('');
  const [draftFile, setDraftFile] = useState<File | null>(null);
  const [recentSubmissionMessage, setRecentSubmissionMessage] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingCases(true);
    try {
      const [h, s] = await Promise.all([api.getHealth(), api.getSession()]);
      setHealth(h);
      setSession(s.session);

      const [casesRes, matchesRes, notifRes, timelineRes] = await Promise.all([
        api.listCases(),
        api.listMatches(),
        api.listNotifications(),
        api.listTimeline(),
      ]);
      setCases(casesRes.cases);
      setMatches(matchesRes.matches);
      setNotifications(notifRes.notifications);
      setUnreadCount(notifRes.unreadCount);
      setTimeline(timelineRes.events);
    } catch (err) {
      console.error('Failed to load workspace data:', err);
    } finally {
      setLoadingCases(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleNavigate = (next: NavPage) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleStartReportWithDraft = (
    type: 'lost' | 'found',
    text: string,
    file?: File | null,
  ) => {
    setDraftText(text);
    setDraftFile(file || null);
    handleNavigate(type);
  };

  const handleCasesCreated = async (created: PublicCaseView[], matchesCreated = 0) => {
    setDraftText('');
    setDraftFile(null);
    const codes = created.map((c) => c.caseCode).join(', ');
    setRecentSubmissionMessage(
      matchesCreated > 0
        ? `Case ${codes} saved and ${matchesCreated} potential match(es) discovered!`
        : `Case ${codes} saved. You can track progress or check Investigations anytime.`,
    );
    await loadWorkspaceData();
    handleNavigate('cases');
  };

  const handleMarkNotificationRead = async (id: string) => {
    await api.markNotificationRead(id);
    await loadWorkspaceData();
  };

  const handleSessionUpdated = async (updated: PublicSessionView) => {
    setSession(updated);
    await loadWorkspaceData();
  };

  return (
    <AppShell
      activePage={page}
      onNavigate={handleNavigate}
      session={session}
      health={health}
      unreadNotifications={unreadCount}
    >
      {page === 'home' && (
        <HomePage
          onNavigate={handleNavigate}
          onStartReportWithDraft={handleStartReportWithDraft}
          health={health}
        />
      )}
      {page === 'lost' && (
        <ReportPage
          type="lost"
          initialDraft={draftText}
          initialFile={draftFile}
          onCreated={handleCasesCreated}
        />
      )}
      {page === 'found' && (
        <ReportPage
          type="found"
          initialDraft={draftText}
          initialFile={draftFile}
          onCreated={handleCasesCreated}
        />
      )}
      {page === 'cases' && (
        <CasesPage
          cases={cases}
          notifications={notifications}
          loading={loadingCases}
          recentSubmissionMessage={recentSubmissionMessage}
          onDismissRecentMessage={() => setRecentSubmissionMessage(null)}
          onRefresh={loadWorkspaceData}
          onMarkNotificationRead={handleMarkNotificationRead}
          onNavigate={handleNavigate}
        />
      )}
      {page === 'investigations' && (
        <InvestigationsPage
          matches={matches}
          cases={cases}
          timeline={timeline}
          onRefresh={loadWorkspaceData}
        />
      )}
      {page === 'authority' && <AuthorityPage cases={cases} />}
      {page === 'access' && (
        <AccessPage
          session={session}
          onSessionUpdated={handleSessionUpdated}
          onContinueAsGuest={() => handleNavigate('lost')}
        />
      )}
    </AppShell>
  );
}
export default App;
