import React, { useState } from 'react';
import { Copy, ExternalLink, FileText, ShieldAlert } from 'lucide-react';
import type { PublicCaseView } from '@shared/types';
import { api, type PoliceComplaintDraft } from '../lib/api';

interface AuthorityPageProps {
  cases: PublicCaseView[];
}

export function AuthorityPage({ cases }: AuthorityPageProps) {
  const selectableCases = cases.filter((c) => c.isMine || c.isDemoSeed);
  const [selectedCaseId, setSelectedCaseId] = useState(selectableCases[0]?.id || '');
  const [extraContext, setExtraContext] = useState('');
  const [draft, setDraft] = useState<PoliceComplaintDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = selectedCaseId || selectableCases[0]?.id;
    if (!targetId) return;
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await api.generatePoliceDraft(targetId, extraContext.trim() || undefined);
      setDraft(res.draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate complaint draft.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!draft) return;
    await navigator.clipboard.writeText(draft.draftText);
    setCopied(true);
  };

  return (
    <div className="mx-auto max-w-[900px] space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-3xl">
          Authority assistance
        </h1>
        <p className="mt-1 text-sm text-[#516276]">
          Prepare structured incident complaint drafts and access verified official portals for lost or
          suspected stolen belongings.
        </p>
      </div>

      <section className="grid grid-cols-1 gap-3 rounded-xl border border-[#e9dcb8] bg-[#fff9e9] p-4 text-xs text-[#624b16] sm:grid-cols-2">
        <div>
          <strong className="block font-bold">What ReFind AI does</strong>
          Structures your item facts into a clear, copy-ready complaint draft and lists official
          government portals.
        </div>
        <div>
          <strong className="block font-bold">What ReFind AI does NOT do</strong>
          We have no police database integration and never submit official FIRs or complaints on your
          behalf. Always file directly with authorities.
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-6 shadow-[0_1px_3px_rgba(18,45,70,0.04)]">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#123a55]">
          <FileText className="h-5 w-5 text-[#08695e]" />
          <span>Complaint draft preparation</span>
        </h2>

        {selectableCases.length === 0 ? (
          <p className="text-sm text-[#64748b]">
            Create a lost or theft-flagged case first to generate a tailored complaint draft.
          </p>
        ) : (
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label htmlFor="draft-case-select" className="block text-xs font-medium text-[#182638]">
                Select case
              </label>
              <select
                id="draft-case-select"
                value={selectedCaseId || selectableCases[0]?.id}
                onChange={(e) => setSelectedCaseId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#ccd7df] bg-white px-3 py-2 text-sm"
              >
                {selectableCases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.caseCode} — {c.title} ({c.type}
                    {c.isSuspectedTheft ? ', suspected theft' : ''})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="draft-notes" className="block text-xs font-medium text-[#182638]">
                Additional context for the draft (optional)
              </label>
              <textarea
                id="draft-notes"
                rows={2}
                value={extraContext}
                onChange={(e) => setExtraContext(e.target.value)}
                placeholder="e.g. Suspected pickpocketing near Metro gate; SIM suspended at 10:30 AM."
                className="mt-1 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
              />
            </div>

            {error && <p className="text-sm text-red-700">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="min-h-[40px] rounded-lg bg-[#08695e] px-4 py-2 text-sm font-bold text-white hover:bg-[#07574e] disabled:opacity-60"
            >
              {loading ? 'Preparing draft...' : 'Generate complaint draft'}
            </button>
          </form>
        )}

        {draft && (
          <div className="space-y-3 border-t border-[#eef2f6] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#075d52]">
                Draft ready ({draft.source === 'gemini' ? 'Gemini Authority Agent' : 'Template'}) —
                review before official filing
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6dfe7] px-3 py-1.5 text-xs font-medium text-[#243b50] hover:border-[#008675]"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copied ? 'Copied!' : 'Copy draft'}</span>
              </button>
            </div>

            <textarea
              readOnly
              rows={11}
              value={draft.draftText}
              aria-label="Generated complaint draft"
              className="w-full rounded-xl border border-[#d6dfe7] bg-[#f7f8fa] p-3 font-mono text-xs text-[#182638]"
            />

            <div>
              <h3 className="text-xs font-bold text-[#123a55]">Recommended next checklist</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-[#516276]">
                {draft.checklist.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-6 shadow-[0_1px_3px_rgba(18,45,70,0.04)]">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#123a55]">
          <ShieldAlert className="h-5 w-5 text-[#08695e]" />
          <span>Verified official portals &amp; safety steps</span>
        </h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-[#516276]">
          <li>Ensure personal safety first — never confront a suspect or meet strangers alone.</li>
          <li>Contact your telecom operator to suspend a lost or stolen SIM card immediately.</li>
          <li>Revoke active sessions on email, banking, and cloud accounts from a trusted device.</li>
        </ol>
        <div className="flex flex-wrap gap-3 pt-2">
          <a
            href="https://www.sancharsaathi.gov.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] px-3.5 py-2 text-sm font-medium text-[#123a55] hover:border-[#008675]"
          >
            <span>Sanchar Saathi (CEIR — block lost/stolen phone)</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href="https://cybercrime.gov.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] px-3.5 py-2 text-sm font-medium text-[#123a55] hover:border-[#008675]"
          >
            <span>National Cyber Crime Reporting Portal</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>
    </div>
  );
}
