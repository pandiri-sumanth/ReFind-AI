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
  const [revealedCode, setRevealedCode] = useState<Record<string, string>>({});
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
      await api.decideClaim(claimId, decision);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record decision.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevealCode = async (claimId: string) => {
    setBusyId(claimId);
    setActionError(null);
    try {
      const res = await api.getHandoverCode(claimId);
      setRevealedCode((prev) => ({ ...prev, [claimId]: res.handoverCode }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to reveal the handover code.');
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
    <div className="mx-auto max-w-[980px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-3xl">
            Investigation center
          </h1>
          <p className="mt-1 text-sm text-[#516276]">
            Compare potential matches, inspect matching evidence and discrepancies, verify private
            ownership, and complete safe handovers.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunSweep}
          disabled={sweeping}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#08695e] px-4 py-2 text-sm font-bold text-white hover:bg-[#07574e] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${sweeping ? 'animate-spin' : ''}`} />
          <span>{sweeping ? 'Matching...' : 'Run autonomous match scan'}</span>
        </button>
      </div>

      <div className="rounded-xl border border-[#e9dcb8] bg-[#fff9e9] px-4 py-3 text-xs text-[#624b16]">
        <strong>Similarity ≠ Confirmed Ownership:</strong> A high match score only indicates visual,
        descriptive, or spatial similarity. Private verification answers and explicit human approval
        are mandatory before any handover code is issued.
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
            No match candidates yet. Report matching lost and found items or click &ldquo;Run
            autonomous match scan&rdquo; to evaluate open cases.
          </div>
        ) : (
          matches.map(({ match, lostCase, foundCase, claim }) => {
            const canDecide = Boolean(claim?.canDecide);
            const canStartClaim =
              lostCase.isMine || Boolean(lostCase.isDemoSeed && foundCase.isDemoSeed);
            return (
              <article
                key={match.id}
                className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-5 shadow-[0_1px_3px_rgba(18,45,70,0.04)] sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#e5f3f0] px-3 py-1 text-xs font-extrabold text-[#075d52] tabular-nums">
                      {match.score}% similarity ({match.confidenceLabel})
                    </span>
                    <span className="rounded-full bg-[#edf1f5] px-2.5 py-0.5 text-xs font-semibold text-[#243b50]">
                      {match.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="h-2 w-32 overflow-hidden rounded-full bg-[#e3e8ee]" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-[#08695e]"
                      style={{ width: `${Math.min(100, Math.max(0, match.score))}%` }}
                    />
                  </div>
                </div>

                {/* Side-by-side comparison */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#e3e8ee] bg-[#fafbfc] p-3.5 text-xs">
                    <div className="font-bold text-[#123a55] uppercase">
                      Lost · {lostCase.caseCode}
                    </div>
                    <div className="mt-1 text-sm font-bold text-[#182638]">{lostCase.title}</div>
                    <div className="mt-1 text-[#516276]">
                      {lostCase.color || 'Color unspecified'}
                      {lostCase.brand ? ` · ${lostCase.brand}` : ''}
                    </div>
                    <div className="mt-1 text-[#64748b]">
                      {lostCase.locationText} · {lostCase.incidentTimeText}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#e3e8ee] bg-[#fafbfc] p-3.5 text-xs">
                    <div className="font-bold text-[#075d52] uppercase">
                      Found · {foundCase.caseCode}
                    </div>
                    <div className="mt-1 text-sm font-bold text-[#182638]">{foundCase.title}</div>
                    <div className="mt-1 text-[#516276]">
                      {foundCase.color || 'Color unspecified'}
                      {foundCase.brand ? ` · ${foundCase.brand}` : ''}
                    </div>
                    <div className="mt-1 text-[#64748b]">
                      {foundCase.locationText} · {foundCase.incidentTimeText}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f7f8fa] p-3 text-xs tabular-nums sm:grid-cols-4">
                  <div>Category: <strong>{match.breakdown.categoryScore}/25</strong></div>
                  <div>Color/Brand: <strong>{match.breakdown.colorBrandScore}/15</strong></div>
                  <div>Description: <strong>{match.breakdown.descriptionScore}/25</strong></div>
                  <div>Location: <strong>{match.breakdown.locationScore}/15</strong></div>
                  <div>Time: <strong>{match.breakdown.timeScore}/10</strong></div>
                  <div>Vision: <strong>{match.breakdown.visionScore}/10</strong></div>
                  <div>
                    AI Semantic:{' '}
                    <strong>
                      {match.breakdown.aiSemanticScore > 0
                        ? `+${match.breakdown.aiSemanticScore}`
                        : match.breakdown.aiSemanticScore}
                    </strong>
                  </div>
                </div>

                {match.explanation.length > 0 && (
                  <div className="rounded-xl border border-[#cde3dc] bg-[#f4fbf9] p-3 text-xs text-[#075d52]">
                    <strong className="block font-bold">Matching evidence</strong>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {match.explanation.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                      {match.aiReasoning && <li>AI reasoning: {match.aiReasoning}</li>}
                    </ul>
                  </div>
                )}

                {match.discrepancies && match.discrepancies.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                    <strong className="block font-bold">Discrepancies to review</strong>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {match.discrepancies.map((d, di) => (
                        <li key={di}>{d}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {!claim && !canStartClaim && (
                  <p className="text-xs text-[#64748b]">
                    Only the person who reported the lost item can start ownership verification.
                  </p>
                )}

                {!claim && canStartClaim && (
                  <button
                    type="button"
                    disabled={busyId === match.id}
                    onClick={() => void handleStartClaim(match.id)}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#08695e] bg-white px-4 py-2 text-sm font-bold text-[#08695e] hover:bg-[#e5f3f0]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Start private ownership verification</span>
                  </button>
                )}

                {claim && claim.status === 'questions_pending' && (
                  <div className="space-y-3 rounded-xl border border-[#d6dfe7] bg-[#f7f8fa] p-4">
                    <h3 className="text-sm font-bold text-[#123a55]">
                      Step 1: Answer private ownership questions
                    </h3>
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
                          placeholder="Enter your private verification answer"
                          className="mt-1 w-full rounded-lg border border-[#ccd7df] bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleSubmitAnswers(claim.id, claim.questions.length)}
                      className="min-h-[40px] rounded-lg bg-[#08695e] px-4 py-2 text-sm font-bold text-white hover:bg-[#07574e]"
                    >
                      Submit answers for human review
                    </button>
                  </div>
                )}

                {claim && claim.status === 'awaiting_human_approval' && (
                  <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
                    <div className="font-bold text-amber-950">
                      Step 2: Awaiting human approval (AI never auto-approves ownership)
                    </div>
                    {claim.aiAssessment && (
                      <div className="rounded-lg bg-white/80 p-2.5 text-xs text-amber-950">
                        <div>
                          <strong>Assessment:</strong>{' '}
                          {claim.aiAssessment.recommendation.replace(/_/g, ' ')} (
                          {Math.round(claim.aiAssessment.confidence * 100)}% alignment) —{' '}
                          {claim.aiAssessment.alignmentSummary}
                        </div>
                        {claim.aiAssessment.concerns.length > 0 && (
                          <div className="mt-1 font-semibold text-red-700">
                            Warnings: {claim.aiAssessment.concerns.join(' ')}
                          </div>
                        )}
                      </div>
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
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#08695e] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#07574e]"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Approve ownership &amp; issue handover code</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleDecide(claim.id, 'rejected')}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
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

                {claim && (claim.status === 'approved' || claim.status === 'completed') && (
                  <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
                    <div className="flex items-center gap-2 font-bold text-emerald-950">
                      <KeyRound className="h-4 w-4" />
                      <span>
                        {claim.handoverUsedAt
                          ? 'Step 3 Complete: Item recovered via single-use handover code.'
                          : `Step 3: Ownership approved · Handover code ${
                              revealedCode[claim.id] || claim.handoverCodeHint || 'issued'
                            }`}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-900">
                      Safe recovery rule: Meet in a staffed public location or institutional helpdesk
                      during daylight hours. Never pay money to retrieve lost property.
                    </p>
                    {!claim.handoverUsedAt && claim.isClaimant && (
                      <div className="space-y-1" role="status" aria-live="polite">
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleRevealCode(claim.id)}
                          className="min-h-[38px] rounded-lg border border-emerald-700 bg-white px-4 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                        >
                          Reveal my handover code
                        </button>
                        {revealedCode[claim.id] && (
                          <p className="text-xs text-emerald-950">
                            Show this code to the finder in person only:{' '}
                            <strong className="font-mono text-sm">{revealedCode[claim.id]}</strong>
                          </p>
                        )}
                      </div>
                    )}
                    {!claim.handoverUsedAt && !claim.isClaimant && (
                      <p className="text-xs text-emerald-900">
                        Ask the owner to show you their handover code in person, then enter it below to confirm.
                      </p>
                    )}
                    {!claim.handoverUsedAt && (
                      <div className="flex flex-wrap gap-2">
                        <input
                          value={handoverInput[claim.id] || ''}
                          onChange={(e) =>
                            setHandoverInput((prev) => ({ ...prev, [claim.id]: e.target.value }))
                          }
                          placeholder="Enter handover code (e.g. RF-123-AB12CD)"
                          aria-label="Single-use handover code"
                          className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-sm"
                        />
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleCompleteHandover(claim.id)}
                          className="min-h-[38px] rounded-lg bg-emerald-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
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
              <li
                key={evt.id}
                className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm"
              >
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
