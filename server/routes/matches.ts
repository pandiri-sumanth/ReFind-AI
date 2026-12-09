import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { CaseRecord, ClaimRecord, MatchRecord, PublicClaimView } from '../../shared/types.js';
import { runMatchingForCase } from '../agents/matchingAgent.js';
import {
  issueSingleUseHandoverCode,
  revealHandoverCode,
  verifySingleUseHandoverCode,
} from '../agents/recoveryAgent.js';
import { notifyUser } from '../agents/trustSafetyAgent.js';
import {
  evaluateVerificationAnswers,
  generateVerificationQuestions,
} from '../agents/verificationAgent.js';
import { config } from '../config.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateId } from '../utils/crypto.js';
import { enforceQuota } from '../utils/quota.js';
import { toPublicCaseView } from '../utils/sanitize.js';

const MAX_SWEEP_CASES = 10;
const SCORE_DISCLAIMER =
  'Similarity score only — it is not proof of ownership. Ownership is verified separately by private questions and human approval.';

const submitAnswersSchema = z.object({
  answers: z.array(z.string().trim().min(1).max(1000)).min(1).max(5),
});

const decideClaimSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reviewerNote: z.string().trim().max(500).optional(),
});

const handoverSchema = z.object({
  code: z.string().trim().min(4).max(40),
});

type HandoverOutcome =
  | { ok: true }
  | { ok: false; reason: string; httpStatus: 400 | 409 | 429 };

const INACTIVE_CASE_STATUSES: CaseRecord['status'][] = ['recovered', 'closed', 'flagged'];
const isInactive = (c: CaseRecord) => INACTIVE_CASE_STATUSES.includes(c.status);

/** Synthetic demo records only ever interact with each other, never with genuine reports. */
const isDemoPair = (lost: CaseRecord, found: CaseRecord) =>
  Boolean(lost.isDemoSeed) && Boolean(found.isDemoSeed);

function isInvolved(lost: CaseRecord, found: CaseRecord, sessionId: string): boolean {
  return (
    lost.ownerSessionId === sessionId ||
    found.ownerSessionId === sessionId ||
    isDemoPair(lost, found)
  );
}

/**
 * Who may approve/reject: the finder (never the claimant). In the synthetic demo sandbox the
 * claimant may also act as the desk, because no real user owns demo records.
 */
function canDecideClaim(
  claim: ClaimRecord,
  lost: CaseRecord,
  found: CaseRecord,
  sessionId: string,
): boolean {
  const isClaimant = claim.claimantSessionId === sessionId;
  const isFinder = found.ownerSessionId === sessionId;
  return (isFinder && !isClaimant) || (isDemoPair(lost, found) && isClaimant);
}

function sanitizeClaim(
  claim: ClaimRecord,
  requesterSessionId: string,
  lost: CaseRecord,
  found: CaseRecord,
): PublicClaimView {
  const {
    handoverCodeHash: _h,
    handoverNonce: _n,
    handoverFailedAttempts: _f,
    handoverLockedUntil: _l,
    ...safe
  } = claim;
  const isClaimant = claim.claimantSessionId === requesterSessionId;
  const isFinder = found.ownerSessionId === requesterSessionId;
  const canDecide = canDecideClaim(claim, lost, found, requesterSessionId);

  return {
    ...safe,
    // Claimant never receives the AI comparison against the finder's private evidence.
    aiAssessment: canDecide ? claim.aiAssessment : undefined,
    answers: isClaimant || isFinder ? claim.answers : [],
    isClaimant,
    canDecide,
  };
}

/** After a claim ends without recovery, put the lost report back into a matchable state. */
async function releaseLostCase(storage: StorageAdapter, lostCaseId: string, now: string) {
  const open = (await storage.listMatchesForCase(lostCaseId)).filter(
    (m) => m.lostCaseId === lostCaseId && m.status === 'potential',
  );
  await storage.mutateCase(lostCaseId, (c) =>
    c.status === 'verification_pending' || c.status === 'verified'
      ? {
          next: { ...c, status: open.length > 0 ? 'match_found' : 'investigating', updatedAt: now },
          result: true,
        }
      : { result: false },
  );
}

async function loadClaimContext(storage: StorageAdapter, claim: ClaimRecord) {
  const [lostCase, foundCase, match] = await Promise.all([
    storage.getCase(claim.lostCaseId),
    storage.getCase(claim.foundCaseId),
    storage.getMatch(claim.matchId),
  ]);
  return { lostCase, foundCase, match };
}

function conflict(res: Response, message: string) {
  res.status(409).json({ error: message });
}

export function createMatchesRouter(storage: StorageAdapter): Router {
  const router = Router();

  router.get('/matches', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const [matches, cases, claims] = await Promise.all([
        storage.listMatches(),
        storage.listCases(),
        storage.listClaims(),
      ]);

      const caseMap = new Map(cases.map((c) => [c.id, c]));

      const enriched = matches
        .map((m) => {
          const lost = caseMap.get(m.lostCaseId);
          const found = caseMap.get(m.foundCaseId);
          if (!lost || !found) return null;
          if (!isInvolved(lost, found, sessionId)) return null;

          const claim = claims.find((cl) => cl.matchId === m.id);
          return {
            match: m,
            lostCase: toPublicCaseView(lost, sessionId),
            foundCase: toPublicCaseView(found, sessionId),
            claim: claim ? sanitizeClaim(claim, sessionId, lost, found) : null,
            scoreDisclaimer: SCORE_DISCLAIMER,
          };
        })
        .filter(Boolean);

      res.json({ matches: enriched });
    } catch (err) {
      next(err);
    }
  });

  /** Autonomous scan limited to the caller's own active cases (bounded cost). */
  router.post('/matches/run', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      if (!(await enforceQuota(storage, req, res, 'matchSweep'))) return;

      const cases = await storage.listCases();
      const mine = cases
        .filter(
          (c) =>
            c.ownerSessionId === sessionId &&
            c.status !== 'flagged' &&
            c.status !== 'recovered' &&
            c.status !== 'closed',
        )
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      const batch = mine.slice(0, MAX_SWEEP_CASES);

      let matchesTouched = 0;
      for (const c of batch) {
        const results = await runMatchingForCase(storage, c);
        matchesTouched += results.length;
      }
      await storage.addTimelineEvent({
        id: generateId('evt'),
        sessionId,
        agent: 'Coordinator',
        action: 'matching_sweep_completed',
        summary: `Re-scanned ${batch.length} of your active case(s)${
          mine.length > batch.length ? ` (capped at ${MAX_SWEEP_CASES})` : ''
        }; ${matchesTouched} match(es) created or updated.`,
        timestamp: new Date().toISOString(),
      });
      res.json({
        ok: true,
        activeCases: batch.length,
        matchesTouched,
        capped: mine.length > batch.length,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/matches/:id/claim', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const match = await storage.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const [lostCase, foundCase] = await Promise.all([
        storage.getCase(match.lostCaseId),
        storage.getCase(match.foundCaseId),
      ]);
      if (!lostCase || !foundCase) {
        res.status(404).json({ error: 'Associated cases not found.' });
        return;
      }

      const demo = isDemoPair(lostCase, foundCase);
      if (!demo) {
        if (foundCase.ownerSessionId === sessionId) {
          res.status(403).json({
            error:
              'You reported the found item, so you cannot claim it. Ownership must be claimed by the person who lost it.',
          });
          return;
        }
        if (lostCase.ownerSessionId !== sessionId) {
          res.status(403).json({
            error: 'Only the owner of the lost report can start ownership verification.',
          });
          return;
        }
      }

      // Idempotent: return the existing claim for this match (deterministic id; legacy ids by matchId).
      const claimId = `claim_${match.id}`;
      let existing = await storage.getClaim(claimId);
      if (!existing) {
        existing = (await storage.listClaims()).find((c) => c.matchId === match.id) ?? null;
      }
      if (existing) {
        res.json({ claim: sanitizeClaim(existing, sessionId, lostCase, foundCase) });
        return;
      }

      if (match.status !== 'potential') {
        conflict(res, `This match is ${match.status.replace(/_/g, ' ')} and cannot be claimed.`);
        return;
      }
      if (isInactive(lostCase) || isInactive(foundCase)) {
        conflict(res, 'A recovered, closed or flagged item cannot be claimed.');
        return;
      }
      if (foundCase.allocatedClaimId || foundCase.status === 'verified') {
        conflict(res, 'This found item is already allocated to another verified claim.');
        return;
      }

      if (!(await enforceQuota(storage, req, res, 'startClaim'))) return;

      const questions = await generateVerificationQuestions(lostCase, foundCase);
      const now = new Date().toISOString();

      const claim: ClaimRecord = {
        id: claimId,
        matchId: match.id,
        lostCaseId: lostCase.id,
        foundCaseId: foundCase.id,
        claimantSessionId: sessionId,
        questions,
        answers: [],
        status: 'questions_pending',
        createdAt: now,
        updatedAt: now,
      };

      const created = await storage.createClaimIfAbsent(claim);
      if (!created) {
        const winner = await storage.getClaim(claimId);
        if (!winner) {
          conflict(res, 'Claim could not be created; please retry.');
          return;
        }
        res.json({ claim: sanitizeClaim(winner, sessionId, lostCase, foundCase) });
        return;
      }

      await storage.saveMatch({ ...match, status: 'verification_requested', updatedAt: now });
      await storage.mutateCase(lostCase.id, (c) =>
        ['reported', 'investigating', 'match_found'].includes(c.status)
          ? { next: { ...c, status: 'verification_pending', updatedAt: now }, result: true }
          : { result: false },
      );

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: lostCase.id,
        sessionId,
        agent: 'VerificationAgent',
        action: 'verification_questions_issued',
        summary: `Generated ${questions.length} private ownership verification questions for ${lostCase.caseCode} ↔ ${foundCase.caseCode}.`,
        timestamp: now,
      });

      res.status(201).json({ claim: sanitizeClaim(claim, sessionId, lostCase, foundCase) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/claims/:id/submit-answers', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const claim = await storage.getClaim(req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const parsed = submitAnswersSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please answer all questions.' });
        return;
      }

      const { lostCase, foundCase } = await loadClaimContext(storage, claim);
      if (!lostCase || !foundCase) {
        res.status(404).json({ error: 'Associated cases not found.' });
        return;
      }

      if (claim.claimantSessionId !== sessionId) {
        res.status(403).json({ error: 'Only the claimant session can submit verification answers.' });
        return;
      }
      if (claim.status !== 'questions_pending') {
        conflict(
          res,
          `Answers cannot be submitted: this claim is already ${claim.status.replace(/_/g, ' ')}.`,
        );
        return;
      }
      if (isInactive(lostCase) || isInactive(foundCase)) {
        conflict(res, 'A recovered, closed or flagged item cannot be verified.');
        return;
      }

      const aiAssessment = await evaluateVerificationAnswers({
        lostCase,
        foundCase,
        questions: claim.questions,
        answers: parsed.data.answers,
      });

      // Atomic transition: only one submission can move questions_pending -> awaiting_human_approval.
      // STRICT SECURITY RULE: AI never auto-approves ownership.
      const now = new Date().toISOString();
      const updated = await storage.mutateClaim(claim.id, (c) =>
        c.status === 'questions_pending'
          ? {
              next: {
                ...c,
                answers: parsed.data.answers,
                aiAssessment,
                status: 'awaiting_human_approval',
                updatedAt: now,
              },
              result: 'ok' as const,
            }
          : { result: 'conflict' as const },
      );
      if (updated !== 'ok') {
        conflict(res, 'Answers were already submitted for this claim.');
        return;
      }
      const fresh = (await storage.getClaim(claim.id)) ?? claim;

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: foundCase.id,
        sessionId,
        agent: 'VerificationAgent',
        action: 'answers_evaluated_for_human_review',
        summary: `Evaluated claimant answers (${aiAssessment.recommendation}); awaiting human approval.`,
        timestamp: now,
      });

      await notifyUser(storage, {
        sessionId: foundCase.ownerSessionId,
        caseId: foundCase.id,
        matchId: claim.matchId,
        claimId: claim.id,
        kind: 'verification_needed',
        title: `Ownership answers ready for review (${foundCase.caseCode})`,
        message: `A claimant answered verification questions for ${foundCase.title}. Human approval is required before issuing a handover code.`,
      });

      res.json({ claim: sanitizeClaim(fresh, sessionId, lostCase, foundCase) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/claims/:id/decide', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const claim = await storage.getClaim(req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const parsed = decideClaimSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid decision payload.' });
        return;
      }

      const { lostCase, foundCase, match } = await loadClaimContext(storage, claim);
      if (!lostCase || !foundCase || !match) {
        res.status(404).json({ error: 'Related records not found.' });
        return;
      }

      if (!canDecideClaim(claim, lostCase, foundCase, sessionId)) {
        res.status(403).json({
          error: 'Only the found-item holder (not the claimant) can approve or reject this claim.',
        });
        return;
      }
      if (claim.status !== 'awaiting_human_approval') {
        conflict(
          res,
          claim.status === 'questions_pending'
            ? 'The claimant has not submitted verification answers yet.'
            : `This claim is already ${claim.status}; it cannot be decided again.`,
        );
        return;
      }

      const now = new Date().toISOString();

      if (parsed.data.decision === 'rejected') {
        const outcome = await storage.mutateClaim(claim.id, (c) =>
          c.status === 'awaiting_human_approval'
            ? {
                next: {
                  ...c,
                  status: 'rejected',
                  reviewerNote: parsed.data.reviewerNote,
                  updatedAt: now,
                },
                result: 'ok' as const,
              }
            : { result: 'conflict' as const },
        );
        if (outcome !== 'ok') {
          conflict(res, 'This claim was already decided.');
          return;
        }

        await storage.saveMatch({ ...match, status: 'rejected', updatedAt: now });
        await releaseLostCase(storage, lostCase.id, now);

        await notifyUser(storage, {
          sessionId: claim.claimantSessionId,
          caseId: lostCase.id,
          claimId: claim.id,
          kind: 'claim_update',
          title: `Claim not approved (${foundCase.caseCode})`,
          message:
            parsed.data.reviewerNote ||
            'The finder could not verify ownership from the provided answers.',
        });

        await storage.addTimelineEvent({
          id: generateId('evt'),
          caseId: foundCase.id,
          sessionId,
          agent: 'VerificationAgent',
          action: 'claim_rejected_by_human',
          summary: `Human reviewer rejected claim ${claim.id}.`,
          timestamp: now,
        });

        const fresh = (await storage.getClaim(claim.id)) ?? claim;
        res.json({ claim: sanitizeClaim(fresh, sessionId, lostCase, foundCase) });
        return;
      }

      // ---- Approval: human decision -> atomically allocate the found item, then issue the code ----
      let issuedNonce = '';
      const issued = await storage.mutateClaim(claim.id, (c) => {
        if (c.status !== 'awaiting_human_approval') return { result: 'conflict' as const };
        const next = { ...issueSingleUseHandoverCode(c, config.sessionSecret), reviewerNote: parsed.data.reviewerNote };
        issuedNonce = next.handoverNonce ?? '';
        return { next, result: 'ok' as const };
      });
      if (issued !== 'ok') {
        conflict(res, 'This claim was already decided.');
        return;
      }

      const allocation = await storage.mutateCase(foundCase.id, (c) => {
        if (isInactive(c)) return { result: 'inactive' as const };
        if (c.allocatedClaimId && c.allocatedClaimId !== claim.id) {
          return { result: 'allocated' as const };
        }
        return {
          next: { ...c, allocatedClaimId: claim.id, status: 'verified' as const, updatedAt: now },
          result: 'ok' as const,
        };
      });

      if (allocation !== 'ok') {
        // Roll the claim back to awaiting review (only our own issuance, matched by nonce).
        await storage.mutateClaim(claim.id, (c) =>
          c.status === 'approved' && c.handoverNonce === issuedNonce
            ? {
                next: {
                  ...c,
                  status: 'awaiting_human_approval',
                  handoverNonce: undefined,
                  handoverCodeHash: undefined,
                  handoverCodeHint: undefined,
                  handoverExpiresAt: undefined,
                  updatedAt: now,
                },
                result: true,
              }
            : { result: false },
        );
        conflict(
          res,
          allocation === 'allocated'
            ? 'This found item is already allocated to another approved claim.'
            : 'This found item is no longer available (recovered, closed or flagged).',
        );
        return;
      }

      await storage.saveMatch({ ...match, status: 'verified', updatedAt: now });
      await storage.mutateCase(lostCase.id, (c) =>
        isInactive(c) ? { result: false } : { next: { ...c, status: 'verified', updatedAt: now }, result: true },
      );

      // Competing claims for the same found item are closed out.
      const siblings = await storage.listMatchesForCase(foundCase.id);
      for (const other of siblings as MatchRecord[]) {
        if (other.id === match.id) continue;
        if (other.status !== 'potential' && other.status !== 'verification_requested') continue;
        await storage.saveMatch({ ...other, status: 'rejected', updatedAt: now });
        const otherClaim =
          (await storage.getClaim(`claim_${other.id}`)) ??
          (await storage.listClaims()).find((cl) => cl.matchId === other.id) ??
          null;
        if (otherClaim && otherClaim.status !== 'completed' && otherClaim.status !== 'rejected') {
          await storage.mutateClaim(otherClaim.id, (c) =>
            c.status === 'completed' || c.status === 'rejected'
              ? { result: false }
              : {
                  next: {
                    ...c,
                    status: 'rejected',
                    reviewerNote: 'This item was allocated to another verified claim.',
                    updatedAt: now,
                  },
                  result: true,
                },
          );
          await notifyUser(storage, {
            sessionId: otherClaim.claimantSessionId,
            caseId: otherClaim.lostCaseId,
            claimId: otherClaim.id,
            kind: 'claim_update',
            title: `Item allocated to another claim (${foundCase.caseCode})`,
            message: 'This found item was allocated to another verified claim.',
          });
        }
        await releaseLostCase(storage, other.lostCaseId, now);
      }

      // The code itself is never put into notification history; the claimant fetches it on demand.
      await notifyUser(storage, {
        sessionId: claim.claimantSessionId,
        caseId: lostCase.id,
        matchId: match.id,
        claimId: claim.id,
        kind: 'recovery_ready',
        title: `Claim approved! Handover ready (${foundCase.caseCode})`,
        message:
          'Ownership was approved. Open Investigations and choose "Reveal my handover code", then show it to the finder at a safe public meeting point or helpdesk.',
      });

      const fresh = (await storage.getClaim(claim.id)) ?? claim;
      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: foundCase.id,
        sessionId,
        agent: 'RecoveryAgent',
        action: 'handover_code_issued',
        summary: `Human approved ownership; issued single-use handover code (${fresh.handoverCodeHint}).`,
        timestamp: now,
      });

      res.json({ claim: sanitizeClaim(fresh, sessionId, lostCase, foundCase) });
    } catch (err) {
      next(err);
    }
  });

  /** Claimant-only: re-derives the plaintext handover code (never stored or notified in clear). */
  router.get('/claims/:id/handover-code', async (req: Request, res: Response, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const claim = await storage.getClaim(req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }
      if (claim.claimantSessionId !== sessionId) {
        res.status(403).json({ error: 'Only the approved claimant can view the handover code.' });
        return;
      }
      const code = revealHandoverCode(claim, config.sessionSecret);
      if (!code) {
        conflict(res, 'No active handover code for this claim (not approved, already used, or expired).');
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ handoverCode: code, expiresAt: claim.handoverExpiresAt });
    } catch (err) {
      next(err);
    }
  });

  router.post('/claims/:id/complete-handover', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const claim = await storage.getClaim(req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const parsed = handoverSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter the handover code.' });
        return;
      }

      const { lostCase, foundCase, match } = await loadClaimContext(storage, claim);
      if (!lostCase || !foundCase) {
        res.status(404).json({ error: 'Associated cases not found.' });
        return;
      }

      // Only the two parties of this claim may complete the handover (claimant shows the code,
      // finder confirms it). Unrelated sessions are rejected before any code check.
      const authorized =
        claim.claimantSessionId === sessionId ||
        foundCase.ownerSessionId === sessionId;
      if (!authorized) {
        res.status(403).json({ error: 'Only the claimant or the finder can complete this handover.' });
        return;
      }
      if (foundCase.allocatedClaimId && foundCase.allocatedClaimId !== claim.id) {
        conflict(res, 'This item is allocated to a different claim.');
        return;
      }

      const now = new Date().toISOString();
      // Atomic: verify + consume the code (or count a failed attempt) in one transaction.
      const outcome = await storage.mutateClaim<HandoverOutcome>(claim.id, (c) => {
        const check = verifySingleUseHandoverCode(c, parsed.data.code);
        if (!check.valid) {
          return {
            ...(check.claim ? { next: check.claim } : {}),
            result: { ok: false as const, reason: check.reason, httpStatus: check.httpStatus },
          };
        }
        return {
          next: { ...c, status: 'completed' as const, handoverUsedAt: now, updatedAt: now },
          result: { ok: true as const },
        };
      });

      if (!outcome) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }
      if (!outcome.ok) {
        res.status(outcome.httpStatus).json({ error: outcome.reason });
        return;
      }

      if (match) await storage.saveMatch({ ...match, status: 'recovered', updatedAt: now });
      await Promise.all([
        storage.mutateCase(lostCase.id, (c) => ({ next: { ...c, status: 'recovered', updatedAt: now }, result: true })),
        storage.mutateCase(foundCase.id, (c) => ({ next: { ...c, status: 'recovered', updatedAt: now }, result: true })),
      ]);

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: lostCase.id,
        sessionId,
        agent: 'RecoveryAgent',
        action: 'item_recovered',
        summary: 'Single-use handover code verified and consumed; item marked recovered.',
        timestamp: now,
      });

      const counterpart =
        sessionId === claim.claimantSessionId ? foundCase.ownerSessionId : claim.claimantSessionId;
      if (counterpart !== sessionId) {
        await notifyUser(storage, {
          sessionId: counterpart,
          caseId: lostCase.id,
          claimId: claim.id,
          kind: 'claim_update',
          title: `Handover completed (${foundCase.caseCode})`,
          message: 'The handover was confirmed and the item is marked recovered.',
        });
      }

      const fresh = (await storage.getClaim(claim.id)) ?? claim;
      res.json({ ok: true, claim: sanitizeClaim(fresh, sessionId, lostCase, foundCase) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
