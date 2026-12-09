import { Router } from 'express';
import { z } from 'zod';
import { runMatchingForCase } from '../agents/matchingAgent.js';
import {
  issueSingleUseHandoverCode,
  verifySingleUseHandoverCode,
} from '../agents/recoveryAgent.js';
import { notifyUser } from '../agents/trustSafetyAgent.js';
import {
  evaluateVerificationAnswers,
  generateVerificationQuestions,
} from '../agents/verificationAgent.js';
import type { StorageAdapter } from '../storage/index.js';
import { generateId } from '../utils/crypto.js';
import { toPublicCaseView } from '../utils/sanitize.js';
import type { ClaimRecord } from '../../shared/types.js';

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

function sanitizeClaim(
  claim: ClaimRecord,
  requesterSessionId: string,
  foundOwnerSessionId: string,
  isDemoSeed?: boolean,
) {
  const { handoverCodeHash: _hidden, ...safe } = claim;
  const canSeeAnswers =
    claim.claimantSessionId === requesterSessionId ||
    foundOwnerSessionId === requesterSessionId ||
    Boolean(isDemoSeed);

  if (canSeeAnswers) {
    return safe;
  }
  return {
    ...safe,
    answers: [],
    aiAssessment: undefined,
  };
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
          const isAuthorized =
            lost.ownerSessionId === sessionId ||
            found.ownerSessionId === sessionId ||
            Boolean(lost.isDemoSeed) ||
            Boolean(found.isDemoSeed);
          if (!isAuthorized) return null;

          const claim = claims.find((cl) => cl.matchId === m.id);
          return {
            match: m,
            lostCase: toPublicCaseView(lost, sessionId),
            foundCase: toPublicCaseView(found, sessionId),
            claim: claim
              ? sanitizeClaim(claim, sessionId, found.ownerSessionId, found.isDemoSeed)
              : null,
          };
        })
        .filter(Boolean);

      res.json({ matches: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post('/matches/run', async (req, res, next) => {
    try {
      const sessionId = req.sessionRecord!.sessionId;
      const cases = await storage.listCases();
      const active = cases.filter(
        (c) => c.status !== 'flagged' && c.status !== 'recovered' && c.status !== 'closed',
      );
      let processed = 0;
      for (const c of active) {
        const resMatches = await runMatchingForCase(storage, c);
        processed += resMatches.length;
      }
      await storage.addTimelineEvent({
        id: generateId('evt'),
        sessionId,
        agent: 'Coordinator',
        action: 'matching_sweep_completed',
        summary: `Ran autonomous matching sweep across ${active.length} active cases (${processed} candidate pairs evaluated).`,
        timestamp: new Date().toISOString(),
      });
      res.json({ ok: true, activeCases: active.length });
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

      const [lostCase, foundCase, existingClaims] = await Promise.all([
        storage.getCase(match.lostCaseId),
        storage.getCase(match.foundCaseId),
        storage.listClaims(),
      ]);

      if (!lostCase || !foundCase) {
        res.status(404).json({ error: 'Associated cases not found.' });
        return;
      }

      if (
        lostCase.ownerSessionId !== sessionId &&
        foundCase.ownerSessionId !== sessionId &&
        !lostCase.isDemoSeed &&
        !foundCase.isDemoSeed
      ) {
        res.status(403).json({ error: 'Only an involved party can initiate verification for this match.' });
        return;
      }

      const existing = existingClaims.find((c) => c.matchId === match.id);
      if (existing) {
        res.json({
          claim: sanitizeClaim(existing, sessionId, foundCase.ownerSessionId, foundCase.isDemoSeed),
        });
        return;
      }

      const questions = await generateVerificationQuestions(lostCase, foundCase);
      const now = new Date().toISOString();

      const claim: ClaimRecord = {
        id: generateId('claim'),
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

      await storage.saveClaim(claim);
      match.status = 'verification_requested';
      match.updatedAt = now;
      await storage.saveMatch(match);

      lostCase.status = 'verification_pending';
      lostCase.updatedAt = now;
      await storage.saveCase(lostCase);

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: lostCase.id,
        sessionId,
        agent: 'VerificationAgent',
        action: 'verification_questions_issued',
        summary: `Generated ${questions.length} private ownership verification questions for ${lostCase.caseCode} ↔ ${foundCase.caseCode}.`,
        timestamp: now,
      });

      res.status(201).json({
        claim: sanitizeClaim(claim, sessionId, foundCase.ownerSessionId, foundCase.isDemoSeed),
      });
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

      const [lostCase, foundCase] = await Promise.all([
        storage.getCase(claim.lostCaseId),
        storage.getCase(claim.foundCaseId),
      ]);
      if (!lostCase || !foundCase) {
        res.status(404).json({ error: 'Associated cases not found.' });
        return;
      }

      if (claim.claimantSessionId !== sessionId && lostCase.ownerSessionId !== sessionId) {
        res.status(403).json({ error: 'Only the claimant session can submit verification answers.' });
        return;
      }

      const aiAssessment = await evaluateVerificationAnswers({
        lostCase,
        foundCase,
        questions: claim.questions,
        answers: parsed.data.answers,
      });

      const now = new Date().toISOString();
      claim.answers = parsed.data.answers;
      claim.aiAssessment = aiAssessment;
      // STRICT SECURITY RULE: AI never auto-approves ownership.
      claim.status = 'awaiting_human_approval';
      claim.updatedAt = now;
      await storage.saveClaim(claim);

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

      res.json({
        claim: sanitizeClaim(claim, sessionId, foundCase.ownerSessionId, foundCase.isDemoSeed),
      });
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

      const [lostCase, foundCase, match] = await Promise.all([
        storage.getCase(claim.lostCaseId),
        storage.getCase(claim.foundCaseId),
        storage.getMatch(claim.matchId),
      ]);
      if (!lostCase || !foundCase || !match) {
        res.status(404).json({ error: 'Related records not found.' });
        return;
      }

      // Authorization: Finder (foundCase owner) or demo reviewer when foundCase is synthetic demo seed
      const authorized =
        foundCase.ownerSessionId === sessionId || Boolean(foundCase.isDemoSeed);
      if (!authorized) {
        res.status(403).json({
          error: 'Only the found-item holder or authorized desk can approve or reject this claim.',
        });
        return;
      }

      const now = new Date().toISOString();

      if (parsed.data.decision === 'rejected') {
        claim.status = 'rejected';
        claim.reviewerNote = parsed.data.reviewerNote;
        claim.updatedAt = now;
        await storage.saveClaim(claim);

        match.status = 'rejected';
        match.updatedAt = now;
        await storage.saveMatch(match);

        await notifyUser(storage, {
          sessionId: claim.claimantSessionId,
          caseId: lostCase.id,
          claimId: claim.id,
          kind: 'claim_update',
          title: `Claim not approved (${foundCase.caseCode})`,
          message: parsed.data.reviewerNote || 'The finder could not verify ownership from the provided answers.',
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

        res.json({
        claim: sanitizeClaim(claim, sessionId, foundCase.ownerSessionId, foundCase.isDemoSeed),
      });
        return;
      }

      // Approved -> issue cryptographic single-use handover code
      const { plaintextCode, updatedClaim } = issueSingleUseHandoverCode(claim);
      updatedClaim.reviewerNote = parsed.data.reviewerNote;
      await storage.saveClaim(updatedClaim);

      match.status = 'verified';
      match.updatedAt = now;
      await storage.saveMatch(match);

      lostCase.status = 'verified';
      lostCase.updatedAt = now;
      foundCase.status = 'verified';
      foundCase.updatedAt = now;
      await Promise.all([storage.saveCase(lostCase), storage.saveCase(foundCase)]);

      await notifyUser(storage, {
        sessionId: claim.claimantSessionId,
        caseId: lostCase.id,
        matchId: match.id,
        claimId: claim.id,
        kind: 'recovery_ready',
        title: `Claim approved! Single-use handover ready (${foundCase.caseCode})`,
        message: `Ownership was approved. Use handover code ${plaintextCode} at a safe public meeting point or helpdesk.`,
      });

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: foundCase.id,
        sessionId,
        agent: 'RecoveryAgent',
        action: 'handover_code_issued',
        summary: `Human approved ownership; issued single-use handover code (${updatedClaim.handoverCodeHint}).`,
        timestamp: now,
      });

      res.json({
        claim: sanitizeClaim(updatedClaim, sessionId, foundCase.ownerSessionId, foundCase.isDemoSeed),
        handoverCode: plaintextCode,
      });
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

      const check = verifySingleUseHandoverCode(claim, parsed.data.code);
      if (!check.valid) {
        res.status(400).json({ error: check.reason || 'Invalid handover code.' });
        return;
      }

      const [lostCase, foundCase, match] = await Promise.all([
        storage.getCase(claim.lostCaseId),
        storage.getCase(claim.foundCaseId),
        storage.getMatch(claim.matchId),
      ]);

      const now = new Date().toISOString();
      claim.handoverUsedAt = now;
      claim.updatedAt = now;
      await storage.saveClaim(claim);

      if (match) {
        match.status = 'recovered';
        match.updatedAt = now;
        await storage.saveMatch(match);
      }
      if (lostCase) {
        lostCase.status = 'recovered';
        lostCase.updatedAt = now;
        await storage.saveCase(lostCase);
      }
      if (foundCase) {
        foundCase.status = 'recovered';
        foundCase.updatedAt = now;
        await storage.saveCase(foundCase);
      }

      await storage.addTimelineEvent({
        id: generateId('evt'),
        caseId: lostCase?.id || foundCase?.id,
        sessionId,
        agent: 'RecoveryAgent',
        action: 'item_recovered',
        summary: `Single-use handover code verified and consumed; item marked recovered.`,
        timestamp: now,
      });

      res.json({
        ok: true,
        claim: sanitizeClaim(claim, sessionId, foundCase?.ownerSessionId || '', foundCase?.isDemoSeed),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
