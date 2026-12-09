import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Compass,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { AgentTimelineEvent, PublicCaseView } from '@shared/types';
import { api, type EnrichedMatch } from '../lib/api';

interface InvestigationsPageProps {
  matches: EnrichedMatch[];
  cases: PublicCaseView[];
  timeline: AgentTimelineEvent[];
  onRefresh: () => Promise<void>;
}

export function InvestigationsPage({
  matches,
  cases,
  timeline,
  onRefresh,
}: InvestigationsPageProps) {
  const [sweeping, setSweeping] = useState(false);
  const [answersByClaim, setAnswersByClaim] = useState<Record<string, string[]>>({});
  const [handoverInput, setHandoverInput] = useState<Record<string, string>>({});
  const [issuedCodeBanner, setIssuedCodeBanner] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const flaggedCases = cases.filter((c) => c.status === 'flagged');

  const handleRunSweep = async () => {
    setSweeping(true);
    setActionError(null);
    try {
      await api.runMatchingSweep();
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Matching sweep failed.');
    } finally {
      setSweeping(false);
    }
  };

  const handleStartClaim = async (matchId: string) => {
    setBusyId(matchId);
    setActionError(null);
    try {
      await api.startClaim(matchId);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start verification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitAnswers = async (claimId: string, questionCount: number) => {
    setBusyId(claimId);
    setActionError(null);
    try {
      const answers = Array.from({ length: questionCount }, (_, idx) =>
        (answersByClaim[claimId]?.[idx] || '').trim(),
      );
      await api.submitClaimAnswers(claimId, answers);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to submit verification answers.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecide = async (claimId: string, decision: 'approved' | 'rejected') => {
    setBusyId(claimId);
    setActionError(null);
    try {
      const res = await api.decideClaim(claimId, decision);
      if (res.handoverCode) {
        setIssuedCodeBanner((prev) => ({ ...prev, [claimId]: res.handoverCode! }));
      }
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record decision.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteHandover = async (claimId: string) => {
    setBusyId(claimId);
    setActionError(null);
    try {
      await api.completeHandover(claimId, handoverInput[claimId] || '');
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Handover verification failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-3xl">
            Investigation center
          </h1>
          <p className="mt-1 text-sm text-[#516276]">
            Explainable autonomous matches, private ownership verification, human approval, and safe recovery.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunSweep}
          disabled={sweeping}
          className="inline-flex items-center gap-2 rounded-lg bg-[#08695e] px-4 py-2 text-sm font-bold text-white hover:bg-[#07574e] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${sweeping ? 'animate-spin' : ''}`} />
          <span>{sweeping ? 'Matching...' : 'Run autonomous match scan'}</span>
        </button>
      </div>

      <div className="rounded-xl border border-[#e9dcb8] bg-[#fff9e9] px-4 py-3 text-xs text-[#624b16]">
        A potential match is never proof of ownership. Private verification answers are reviewed with
        human approval before any single-use handover code is issued.
      </div>

      {actionError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          {actionError}
        </div>
      )}

      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#123a55]">
          <Compass className="h-5 w-5 text-[#08695e]" />
          <span>Potential matches ({matches.length})</span>
        </h2>

        {matches.length === 0 ? (
          <div className="rounded-2xl border border-[#e0e6ec] bg-white p-6 text-sm text-[#516276]">
            No match candidates yet. Report a lost item matching one of the found items (for example,
            &ldquo;Black wireless earbuds&rdquo; near Central Library) or click &ldquo;Run autonomous match scan&rdquo;.
          </div>
        ) : (
          matches.map(({ match, lostCase, foundCase, claim }) => {
            const canDecide = foundCase.isMine || Boolean(foundCase.isDemoSeed);
            return (
              <article
                key={match.id}
                className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#e5f3f0] px-3 py-1 text-xs font-extrabold text-[#075d52]">
                        {match.score}% match ({match.confidenceLabel})
                      </span>
                      <span className="rounded-full bg-[#edf1f5] px-2.5 py-0.5 text-xs font-semibold text-[#243b50]">
                        {match.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-[#123a55]">
                      Lost: {lostCase.title} ({lostCase.caseCode}) ↔ Found: {foundCase.title} (
                      {foundCase.caseCode})
                    </h3>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f7f8fa] p-3 text-xs sm:grid-cols-4">
                  <div>Category: <strong>{match.breakdown.categoryScore}/25</strong></div>
                  <div>Color/Brand: <strong>{match.breakdown.colorBrandScore}/15</strong></div>
                  <div>Description: <strong>{match.breakdown.descriptionScore}/25</strong></div>
                  <div>Location: <strong>{match.breakdown.locationScore}/15</strong></div>
                  <div>Time: <strong>{match.breakdown.timeScore}/10</strong></div>
                  <div>Vision: <strong>{match.breakdown.visionScore}/10</strong></div>
                  <div>AI Semantic: <strong>{match.breakdown.aiSemanticScore > 0 ? `+${match.breakdown.aiSemanticScore}` : match.breakdown.aiSemanticScore}</strong></div>
                </div>

                {match.explanation.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-[#516276]">
                    {match.explanation.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                    {match.aiReasoning && <li className="text-[#075d52]">AI summary: {match.aiReasoning}</li>}
                  </ul>
                )}

                {match.discrepancies && match.discrepancies.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                    <strong>Discrepancies to review:</strong>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {match.discrepancies.map((d, di) => (
                        <li key={di}>{d}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {!claim && (
                  <button
                    type="button"
                    disabled={busyId === match.id}
                    onClick={() => void handleStartClaim(match.id)}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#08695e] bg-white px-4 py-2 text-sm font-bold text-[#08695e] hover:bg-[#e5f3f0]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Start private ownership verification</span>
                  </button>
                )}

                {claim && claim.status === 'questions_pending' && (
                  <div className="space-y-3 rounded-xl border border-[#d6dfe7] bg-[#f7f8fa] p-4">
                    <h4 className="text-sm font-bold text-[#123a55]">
                      Answer private ownership questions
                    </h4>
                    {claim.questions.map((q, qi) => (
                      <div key={qi}>
                        <label className="block text-xs font-medium text-[#182638]">{q}</label>
                        <input
                          value={answersByClaim[claim.id]?.[qi] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAnswersByClaim((prev) => {
                              const arr = [...(prev[claim.id] || [])];
                              arr[qi] = val;
                              return { ...prev, [claim.id]: arr };
                            });
                          }}
                          placeholder="Your private verification answer"
                          className="mt-1 w-full rounded-lg border border-[#ccd7df] bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleSubmitAnswers(claim.id, claim.questions.length)}
                      className="rounded-lg bg-[#08695e] px-4 py-2 text-sm font-bold text-white hover:bg-[#07574e]"
                    >
                      Submit answers for human review
                    </button>
                  </div>
                )}

                {claim && claim.status === 'awaiting_human_approval' && (
                  <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
                    <div className="font-bold text-amber-950">
                      Awaiting human approval (AI never auto-approves ownership)
                    </div>
                    {claim.aiAssessment && (
                      <p className="text-xs text-amber-900">
                        Verification summary ({claim.aiAssessment.recommendation.replace(/_/g, ' ')},{' '}
                        {Math.round(claim.aiAssessment.confidence * 100)}% alignment):{' '}
                        {claim.aiAssessment.alignmentSummary}
                      </p>
                    )}
                    <div className="space-y-1 text-xs text-[#182638]">
                      {claim.questions.map((q, qi) => (
                        <div key={qi}>
                          <strong>Q{qi + 1}:</strong> {q} → <em>{claim.answers[qi]}</em>
                        </div>
                      ))}
                    </div>

                    {canDecide ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleDecide(claim.id, 'approved')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#08695e] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#07574e]"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Approve ownership &amp; issue handover code</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleDecide(claim.id, 'rejected')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-4 w-4" />
                          <span>Reject claim</span>
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-[#64748b]">
                        Only the found-item holder session can approve or reject this claim.
                      </p>
                    )}
                  </div>
                )}

                {claim && claim.status === 'approved' && (
                  <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
                    <div className="flex items-center gap-2 font-bold text-emerald-950">
                      <KeyRound className="h-4 w-4" />
                      <span>
                        {claim.handoverUsedAt
                          ? 'Item recovered! Single-use handover completed.'
                          : `Ownership approved · Handover code ${
                              issuedCodeBanner[claim.id] || claim.handoverCodeHint || 'issued'
                            }`}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-900">
                      Safe recovery rule: Meet in a staffed public location or institutional helpdesk
                      during daylight hours. Never pay money to retrieve lost property.
                    </p>
                    {!claim.handoverUsedAt && (
                      <div className="flex flex-wrap gap-2">
                        <input
                          value={handoverInput[claim.id] || ''}
                          onChange={(e) =>
                            setHandoverInput((prev) => ({ ...prev, [claim.id]: e.target.value }))
                          }
                          placeholder="Enter handover code (e.g. RF-123-ABCD)"
                          aria-label="Single-use handover code"
                          className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-sm"
                        />
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleCompleteHandover(claim.id)}
                          className="rounded-lg bg-emerald-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
                        >
                          Verify &amp; mark recovered
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {claim && claim.status === 'rejected' && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                    Claim rejected by human reviewer. {claim.reviewerNote || ''}
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>

      {flaggedCases.length > 0 && (
        <section className="rounded-2xl border border-[#e0e6ec] bg-white p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#123a55]">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>Suspicious / duplicate report review ({flaggedCases.length})</span>
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            {flaggedCases.map((fc) => (
              <li key={fc.id} className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <strong className="font-mono text-[#123a55]">{fc.caseCode}</strong> — {fc.title}
                <p className="mt-0.5 text-xs text-amber-900">{fc.flagReason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-[#e0e6ec] bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-[#123a55]">
          <Activity className="h-4 w-4 text-[#08695e]" />
          <span>Real AI &amp; coordinator activity timeline</span>
        </h2>
        {timeline.length === 0 ? (
          <p className="mt-3 text-sm text-[#64748b]">No agent operations recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#eef2f6]">
            {timeline.slice(0, 20).map((evt) => (
              <li key={evt.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm">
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
