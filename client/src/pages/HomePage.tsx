import React, { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  ImagePlus,
  KeyRound,
  PlusCircle,
  Search,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { HealthResponse } from '@shared/types';
import type { NavPage } from '../components/AppShell';

interface HomePageProps {
  onNavigate: (page: NavPage) => void;
  onStartReportWithDraft: (type: 'lost' | 'found', draftText: string, file?: File | null) => void;
  health: HealthResponse | null;
}

export function HomePage({ onNavigate, onStartReportWithDraft, health }: HomePageProps) {
  const [situationText, setSituationText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [guidanceMessage, setGuidanceMessage] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = situationText.trim();
    if (!trimmed) return;

    const lower = trimmed.toLowerCase();
    if (lower.includes('found')) {
      onStartReportWithDraft('found', trimmed, selectedFile);
      return;
    }
    if (lower.includes('stol') || lower.includes('theft') || lower.includes('snatch')) {
      setGuidanceMessage(
        'If you suspect theft, prioritize personal safety and avoid confrontation. We can create a theft-flagged recovery case and prepare authority guidance.',
      );
      return;
    }
    onStartReportWithDraft('lost', trimmed, selectedFile);
  };

  return (
    <div className="space-y-8">
      <section className="mx-auto max-w-[780px]">
        <div className="text-xs font-bold tracking-[2px] text-[#08766a] uppercase">
          Your recovery assistant
        </div>
        <h1 className="mt-2.5 text-3xl leading-tight font-extrabold tracking-tight text-[#123a55] sm:text-5xl">
          Lost something?
          <br />
          Start here.
        </h1>
        <p className="mt-3 text-base text-[#516276]">
          Describe what happened in your own words. Get practical guidance, create a guest case without
          an account, check potential matches, and verify ownership safely.
        </p>

        {guidanceMessage && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-[#bde2d7] bg-[#e5f3f0] p-4 text-sm text-[#075d52]"
          >
            <p className="font-semibold">{guidanceMessage}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onStartReportWithDraft('lost', situationText.trim(), selectedFile)}
                className="rounded-lg bg-[#08695e] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#07574e]"
              >
                Create theft-flagged case
              </button>
              <button
                type="button"
                onClick={() => onNavigate('authority')}
                className="rounded-lg border border-[#08695e] bg-white px-3.5 py-2 text-xs font-semibold text-[#08695e]"
              >
                Open Authority Assistance
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="mt-6 rounded-2xl border border-[#cad9e0] bg-white p-4 shadow-[0_8px_30px_rgba(18,45,70,0.06)]"
        >
          <label htmlFor="situation-input" className="block text-sm font-medium text-[#516276]">
            Describe your situation
          </label>
          <textarea
            id="situation-input"
            value={situationText}
            onChange={(e) => setSituationText(e.target.value)}
            rows={4}
            required
            placeholder="I lost my phone on the way to college and cannot receive OTPs..."
            className="mt-2 w-full resize-y rounded-lg border-0 bg-white p-2 text-[#182638] placeholder:text-[#94a3b8] focus:outline-none"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#eef2f6] pt-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] px-3 py-1.5 text-xs font-medium text-[#243b50] hover:border-[#008675]">
              <ImagePlus className="h-4 w-4 text-[#08695e]" />
              <span>{selectedFile ? selectedFile.name : 'Attach optional photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-[#08695e] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#07574e]"
            >
              <span>Continue to guided report</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        <p className="mt-2 text-xs text-[#64748b]">
          {health?.geminiConfigured
            ? `Connected to ${health.geminiModel} backend · Guest sessions work immediately without OTP.`
            : 'Guest mode active · Conversational Gemini AI activates once GEMINI_API_KEY is configured on the server.'}
        </p>
      </section>

      <section className="mx-auto max-w-[960px]">
        <h2 className="text-lg font-bold text-[#123a55]">Or choose a starting point</h2>
        <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('lost')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <Search className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">I lost something</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Start a recovery case as a guest</small>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('found')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <PlusCircle className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">I found something</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Help return an item safely</small>
          </button>

          <button
            type="button"
            onClick={() => {
              setSituationText('My phone or belonging was stolen and I need safe next steps.');
              setGuidanceMessage(
                'For suspected theft, do not confront anyone. Secure your accounts, flag the case as theft, and prepare a complaint draft.',
              );
            }}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <ShieldAlert className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">Possible theft</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Get safe next steps & guidance</small>
          </button>

          <button
            type="button"
            onClick={() => onStartReportWithDraft('lost', 'Assisted report on behalf of someone else: ')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <Users className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">Help someone else</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Assisted reporting without login</small>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('cases')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <Briefcase className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">Track a case</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Check progress and alerts</small>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('access')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <KeyRound className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">Can&apos;t access account?</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Use recovery credentials without OTP</small>
          </button>
        </div>
      </section>

      <section className="mx-auto max-w-[960px] rounded-xl border border-[#e9dcb8] bg-[#fff9e9] px-4 py-3 text-xs text-[#624b16]">
        Immediate danger or active threat? Contact local emergency services right away. ReFind AI is a
        recovery coordination tool and is not an emergency dispatch or official police service.
      </section>
    </div>
  );
}
