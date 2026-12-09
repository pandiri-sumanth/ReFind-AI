import React from 'react';
import { Activity, Compass } from 'lucide-react';
import type { AgentTimelineEvent } from '@shared/types';

interface InvestigationsPageProps {
  timeline: AgentTimelineEvent[];
  onRefresh: () => void;
}

export function InvestigationsPage({ timeline, onRefresh }: InvestigationsPageProps) {
  return (
    <div className="mx-auto max-w-[900px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-3xl">
            Investigation center
          </h1>
          <p className="mt-1 text-sm text-[#516276]">
            Review autonomous match candidates, explainable evidence, and real agent actions.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="rounded-lg border border-[#d6dfe7] bg-white px-3.5 py-2 text-sm font-medium text-[#243b50] hover:border-[#008675]"
        >
          Refresh activity
        </button>
      </div>

      <section className="rounded-2xl border border-[#e0e6ec] bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-[#123a55]">
          <Compass className="h-4 w-4 text-[#08695e]" />
          <span>Match discovery & ownership verification</span>
        </h2>
        <p className="mt-2 text-sm text-[#516276]">
          A potential match is never proof of ownership on its own. Once matching is triggered between
          lost and found cases, candidates and private verification prompts appear here for human review.
        </p>
      </section>

      <section className="rounded-2xl border border-[#e0e6ec] bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-[#123a55]">
          <Activity className="h-4 w-4 text-[#08695e]" />
          <span>Agent investigation timeline</span>
        </h2>
        {timeline.length === 0 ? (
          <p className="mt-3 text-sm text-[#64748b]">
            No agent operations recorded yet. Create a lost or found case to begin.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[#eef2f6]">
            {timeline.map((evt) => (
              <li key={evt.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                <div>
                  <span className="inline-block rounded-md bg-[#e5f3f0] px-2 py-0.5 text-xs font-bold text-[#075d52]">
                    {evt.agent}
                  </span>
                  <span className="ml-2 text-xs font-medium text-[#64748b]">{evt.action}</span>
                  <p className="mt-1 text-[#182638]">{evt.summary}</p>
                </div>
                <time className="text-xs text-[#64748b]">
                  {new Date(evt.timestamp).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
