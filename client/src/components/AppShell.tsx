import React from 'react';
import {
  Bell,
  Briefcase,
  Compass,
  Home,
  KeyRound,
  PlusCircle,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { HealthResponse, PublicSessionView } from '@shared/types';

export type NavPage =
  | 'home'
  | 'lost'
  | 'found'
  | 'cases'
  | 'investigations'
  | 'authority'
  | 'access';

const PAGE_LABELS: Record<NavPage, string> = {
  home: 'Get help',
  lost: 'Report lost',
  found: 'Report found',
  cases: 'My cases',
  investigations: 'Investigations',
  authority: 'Authority assistance',
  access: 'Account access',
};

interface AppShellProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  session: PublicSessionView | null;
  health: HealthResponse | null;
  unreadNotifications: number;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Get help', icon: Home },
  { id: 'lost', label: 'Report lost', icon: Search },
  { id: 'found', label: 'Report found', icon: PlusCircle },
  { id: 'cases', label: 'My cases', icon: Briefcase },
  { id: 'investigations', label: 'Investigations', icon: Compass },
  { id: 'authority', label: 'Authority assistance', icon: ShieldAlert },
  { id: 'access', label: 'Account access', icon: KeyRound },
];

export function AppShell({
  activePage,
  onNavigate,
  session,
  health,
  unreadNotifications,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-screen bg-[#f7f8fa] text-[#182638] md:grid md:grid-cols-[252px_1fr]">
      <aside className="border-b border-[#e3e8ee] bg-white px-4 py-4 md:flex md:flex-col md:gap-6 md:border-b-0 md:border-r md:px-5 md:py-6">
        <div className="flex items-center justify-between md:block">
          <div>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="text-left text-2xl font-extrabold tracking-tight text-[#123a55]"
            >
              ReFind<span className="text-[#008675]"> AI</span>
            </button>
            <p className="mt-0.5 text-xs text-[#64748b]">Beyond Finding. Towards Recovery.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('cases')}
            className="relative inline-flex items-center gap-1.5 rounded-lg border border-[#d6dfe7] bg-white px-2.5 py-1.5 text-xs font-medium text-[#243b50] md:hidden"
            aria-label={`Notifications (${unreadNotifications} unread)`}
          >
            <Bell className="h-4 w-4 text-[#08695e]" />
            {unreadNotifications > 0 && (
              <span className="rounded-full bg-[#08695e] px-1.5 py-0.5 text-[10px] font-bold text-white">
                {unreadNotifications}
              </span>
            )}
          </button>
        </div>

        <nav
          aria-label="Main navigation"
          className="mt-3 flex gap-1.5 overflow-x-auto pb-1 md:mt-0 md:grid md:gap-1 md:overflow-visible md:pb-0"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                  isActive
                    ? 'bg-[#e5f3f0] font-bold text-[#075d52]'
                    : 'text-[#46576b] hover:bg-[#eef3f6]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto hidden border-t border-[#e3e8ee] pt-4 md:block">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-full border border-[#bde2d7] bg-[#e5f3f0] px-2.5 py-1 text-xs font-semibold text-[#075d52]">
              {session?.mode === 'recovered' ? 'Recovered access' : 'Guest mode'}
            </span>
            {health && (
              <span className="inline-flex items-center rounded-full border border-[#d6dfe7] bg-[#f7f8fa] px-2.5 py-1 text-[11px] font-medium text-[#516276]">
                {health.storageMode === 'firestore' ? 'Firestore' : 'Local demo'}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-[#64748b]">
            {health?.geminiConfigured
              ? `Gemini ready (${health.geminiModel})`
              : 'Set GEMINI_API_KEY in .env to enable live Gemini AI'}
          </p>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-8 md:px-11 md:py-8">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-[#64748b]">
            Recovery workspace / <span className="font-medium text-[#182638]">{PAGE_LABELS[activePage]}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('cases')}
              className="hidden items-center gap-1.5 rounded-lg border border-[#d6dfe7] bg-white px-3 py-2 text-sm text-[#243b50] hover:border-[#008675] md:inline-flex"
              aria-label={`View notifications and cases (${unreadNotifications} unread)`}
            >
              <Bell className="h-4 w-4 text-[#08695e]" />
              <span>Alerts</span>
              {unreadNotifications > 0 && (
                <span className="rounded-full bg-[#08695e] px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {unreadNotifications}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('access')}
              className="rounded-lg border border-[#d6dfe7] bg-white px-3.5 py-2 text-sm font-medium text-[#243b50] hover:border-[#008675]"
            >
              {session?.hasRecoveryCredential ? session.recoveryHandle : 'Access account'}
            </button>
          </div>
        </header>

        {children}
      </main>
    </div>
  );
}
