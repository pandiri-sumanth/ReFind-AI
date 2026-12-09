import React from 'react';
import { ExternalLink, ShieldAlert } from 'lucide-react';
import type { PublicCaseView } from '@shared/types';

interface AuthorityPageProps {
  cases: PublicCaseView[];
}

export function AuthorityPage({ cases }: AuthorityPageProps) {
  const myTheftCases = cases.filter((c) => c.isMine && c.isSuspectedTheft);

  return (
    <div className="mx-auto max-w-[900px] space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-3xl">
          Authority assistance
        </h1>
        <p className="mt-1 text-sm text-[#516276]">
          Practical guidance and verified official services for lost or suspected stolen belongings.
        </p>
      </div>

      <section className="rounded-xl border border-[#e9dcb8] bg-[#fff9e9] p-4 text-sm text-[#624b16]">
        <strong>Important boundary:</strong> ReFind AI does not file official police reports or connect
        directly to law enforcement databases. Always use official government portals or local police
        stations for formal filings.
      </section>

      <section className="rounded-2xl border border-[#e0e6ec] bg-white p-6 space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#123a55]">
          <ShieldAlert className="h-5 w-5 text-[#08695e]" />
          <span>Immediate steps for suspected theft or lost devices</span>
        </h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-[#516276]">
          <li>Ensure your physical safety first — never confront a suspect or travel alone to unverified locations.</li>
          <li>Contact your telecom provider to suspend your SIM if a phone was lost or stolen.</li>
          <li>Sign out of banking, email, and cloud accounts from a trusted secondary device.</li>
          <li>Record item details, approximate location, time, and case code for official reporting.</li>
        </ol>

        <div className="border-t border-[#eef2f6] pt-4">
          <h3 className="text-sm font-bold text-[#182638]">Verified official portals</h3>
          <div className="mt-2.5 flex flex-wrap gap-3">
            <a
              href="https://www.sancharsaathi.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] px-3.5 py-2 text-sm font-medium text-[#123a55] hover:border-[#008675]"
            >
              <span>Sanchar Saathi (CEIR — block lost/stolen phone)</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://cybercrime.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] px-3.5 py-2 text-sm font-medium text-[#123a55] hover:border-[#008675]"
            >
              <span>National Cyber Crime Reporting Portal</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#e0e6ec] bg-white p-6">
        <h2 className="text-base font-bold text-[#123a55]">Your theft-flagged cases</h2>
        {myTheftCases.length === 0 ? (
          <p className="mt-2 text-sm text-[#64748b]">
            No theft-flagged cases in your current session.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {myTheftCases.map((c) => (
              <li key={c.id} className="rounded-lg border border-[#e3e8ee] p-3 text-sm">
                <strong className="font-mono text-[#123a55]">{c.caseCode}</strong> — {c.title} (
                {c.locationText}, {c.incidentTimeText})
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
