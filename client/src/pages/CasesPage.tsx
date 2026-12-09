import React, { useState } from 'react';
import { Bell, Check, CheckCircle2, Clock, MapPin, Search, ShieldAlert } from 'lucide-react';
import type { NotificationRecord, PublicCaseView } from '@shared/types';
import type { NavPage } from '../components/AppShell';

interface CasesPageProps {
  cases: PublicCaseView[];
  notifications: NotificationRecord[];
  loading: boolean;
  recentSubmissionMessage?: string | null;
  onDismissRecentMessage?: () => void;
  onRefresh: () => void;
  onMarkNotificationRead: (id: string) => void;
  onNavigate: (page: NavPage) => void;
}

const STATUS_BADGE: Record<string, string> = {
  reported: 'bg-[#edf1f5] text-[#243b50]',
  investigating: 'bg-[#e5f3f0] text-[#075d52]',
  match_found: 'bg-teal-100 text-teal-900',
  verification_pending: 'bg-amber-100 text-amber-900',
  verified: 'bg-emerald-100 text-emerald-900',
  recovered: 'bg-emerald-700 text-white',
  flagged: 'bg-amber-100 text-amber-900',
  closed: 'bg-slate-200 text-slate-700',
};

const CASE_STEPS = ['reported', 'match_found', 'verification_pending', 'verified', 'recovered'];

export function CasesPage({
  cases,
  notifications,
  loading,
  recentSubmissionMessage,
  onDismissRecentMessage,
  onRefresh,
  onMarkNotificationRead,
  onNavigate,
}: CasesPageProps) {
  const [scope, setScope] = useState<'mine' | 'all' | 'institutional' | 'theft'>('mine');
  const [query, setQuery] = useState('');

  const filtered = cases.filter((c) => {
    if (scope === 'mine' && !c.isMine) return false;
    if (scope === 'institutional' && !c.institutionalTag) return false;
    if (scope === 'theft' && !c.isSuspectedTheft) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return [c.caseCode, c.title, c.description, c.locationText, c.color, c.brand, c.institutionalTag || '']
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-3xl">
            Cases &amp; Notifications
          </h1>
          <p className="mt-1 text-sm text-[#516276]">
            Track recovery progress, institutional desk reports, and persistent alerts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('lost')}
            className="min-h-[38px] rounded-lg bg-[#08695e] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#07574e]"
          >
            + Report lost
          </button>
          <button
            type="button"
            onClick={() => onNavigate('found')}
            className="min-h-[38px] rounded-lg border border-[#d6dfe7] bg-white px-3.5 py-2 text-sm font-medium text-[#243b50] hover:border-[#008675]"
          >
            + Report found
          </button>
        </div>
      </div>

      {recentSubmissionMessage && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
            <span>{recentSubmissionMessage}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('investigations')}
              className="rounded-lg bg-[#08695e] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#07574e]"
            >
              Open Investigations
            </button>
            {onDismissRecentMessage && (
              <button
                type="button"
                onClick={onDismissRecentMessage}
                className="text-xs font-medium text-emerald-900 underline"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {notifications.length > 0 && (
        <section className="rounded-2xl border border-[#e0e6ec] bg-white p-5 shadow-[0_1px_3px_rgba(18,45,70,0.04)]">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#123a55]">
              <Bell className="h-4 w-4 text-[#08695e]" />
              <span>Notifications ({notifications.filter((n) => !n.read).length} unread)</span>
            </h2>
            <button
              type="button"
              onClick={onRefresh}
              className="text-xs font-semibold text-[#08695e] hover:underline"
            >
              Refresh
            </button>
          </div>
          <ul className="mt-3 divide-y divide-[#eef2f6]">
            {notifications.slice(0, 6).map((n) => (
              <li key={n.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                <div>
                  <p className={n.read ? 'font-medium text-[#516276]' : 'font-bold text-[#182638]'}>
                    {n.title}
                  </p>
                  <p className="text-xs text-[#64748b]">{n.message}</p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => onMarkNotificationRead(n.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#d6dfe7] px-2.5 py-1 text-xs text-[#243b50] hover:border-[#008675]"
                  >
                    <Check className="h-3 w-3" />
                    <span>Mark read</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-[#e0e6ec] bg-white p-5 shadow-[0_1px_3px_rgba(18,45,70,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef2f6] pb-4">
          <div className="inline-flex flex-wrap rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] p-1">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                scope === 'mine' ? 'bg-white text-[#075d52] shadow-xs' : 'text-[#516276]'
              }`}
            >
              My session ({cases.filter((c) => c.isMine).length})
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                scope === 'all' ? 'bg-white text-[#075d52] shadow-xs' : 'text-[#516276]'
              }`}
            >
              All active &amp; demo ({cases.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('institutional')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                scope === 'institutional' ? 'bg-white text-[#075d52] shadow-xs' : 'text-[#516276]'
              }`}
            >
              Institutional desk ({cases.filter((c) => Boolean(c.institutionalTag)).length})
            </button>
            <button
              type="button"
              onClick={() => setScope('theft')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                scope === 'theft' ? 'bg-white text-[#075d52] shadow-xs' : 'text-[#516276]'
              }`}
            >
              Theft-flagged ({cases.filter((c) => c.isSuspectedTheft).length})
            </button>
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#64748b]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search case code, item, or area"
              aria-label="Search cases"
              className="w-full rounded-lg border border-[#ccd7df] py-1.5 pr-3 pl-9 text-sm"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-[#64748b]">Loading cases...</p>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-[#182638]">
              {scope === 'mine'
                ? 'No cases created in this session yet.'
                : 'No matching cases found.'}
            </p>
            <p className="mt-1 text-xs text-[#64748b]">
              Start a lost or found report, or switch to &ldquo;All active &amp; demo&rdquo;.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#e3e8ee]">
            {filtered.map((c) => {
              const stepIdx = CASE_STEPS.indexOf(c.status);
              return (
                <article key={c.id} className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#123a55]">
                          {c.caseCode}
                        </span>
                        <span className="rounded-full bg-[#e5f3f0] px-2.5 py-0.5 text-xs font-semibold text-[#075d52] uppercase">
                          {c.type}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            STATUS_BADGE[c.status] || STATUS_BADGE.reported
                          }`}
                        >
                          {c.status.replace(/_/g, ' ')}
                        </span>
                        {c.institutionalTag && (
                          <span className="rounded-full border border-[#d6dfe7] bg-[#f7f8fa] px-2 py-0.5 text-[11px] font-medium text-[#123a55]">
                            {c.institutionalTag}
                          </span>
                        )}
                        {c.isDemoSeed && (
                          <span className="rounded-full border border-[#d6dfe7] px-2 py-0.5 text-[11px] text-[#64748b]">
                            Demo sample
                          </span>
                        )}
                        {c.isSuspectedTheft && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            <ShieldAlert className="h-3 w-3" />
                            Suspected theft
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-base font-bold text-[#182638]">{c.title}</h3>
                    </div>

                    {c.images.length > 0 && c.images[0].dataUrl && (
                      <img
                        src={c.images[0].dataUrl}
                        alt={c.title}
                        className="h-16 w-16 rounded-lg border border-[#e0e6ec] object-cover"
                      />
                    )}
                  </div>

                  {c.description && <p className="mt-1.5 text-sm text-[#516276]">{c.description}</p>}

                  {stepIdx >= 0 && (
                    <div className="mt-3 flex items-center gap-1.5" aria-label="Case progress">
                      {CASE_STEPS.map((st, idx) => (
                        <div key={st} className="flex flex-1 items-center gap-1">
                          <div
                            className={`h-1.5 w-full rounded-full ${
                              idx <= stepIdx ? 'bg-[#08695e]' : 'bg-[#e3e8ee]'
                            }`}
                            title={st.replace(/_/g, ' ')}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-2.5 flex flex-wrap gap-4 text-xs text-[#64748b]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {c.locationText}
                      {c.areaHint ? ` (${c.areaHint})` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {c.incidentTimeText}
                    </span>
                    {c.color && <span>Color: {c.color}</span>}
                    {c.brand && <span>Brand: {c.brand}</span>}
                  </div>

                  {c.flagReason && (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                      {c.flagReason}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
