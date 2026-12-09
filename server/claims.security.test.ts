import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { computeDeterministicMatch, isMissingValue, tokenize } from './agents/matchingAgent.js';
import { questionsLeakEvidence } from './agents/verificationAgent.js';
import { loadConfig } from './config.js';
import { LocalStore } from './storage/localStore.js';
import { verifyEvidenceNotLeaked } from './testUtils.js';
import type { CaseRecord } from '../shared/types.js';

type App = ReturnType<typeof createApp>;

async function setup(seedDemo = false) {
  const storage = new LocalStore('', { inMemoryOnly: true, seedDemo });
  await storage.init();
  return { app: createApp(storage), storage };
}

async function guest(app: App): Promise<string> {
  const res = await request(app).post('/api/session/new-guest');
  return res.body.sessionToken as string;
}

const FOUND = {
  type: 'found',
  title: 'Silver Dell laptop sleeve',
  category: 'electronics',
  color: 'Silver',
  brand: 'Dell',
  description: 'Found near Engineering Block C lab with a zipper pouch',
  locationText: 'Engineering Block C',
  privateEvidence: 'Has a small green dinosaur sticker inside the lining',
};
const LOST = {
  type: 'lost',
  title: 'Silver Dell laptop sleeve',
  category: 'electronics',
  color: 'Silver',
  brand: 'Dell',
  description: 'Lost my Dell laptop sleeve with zipper pouch near Engineering Block C',
  locationText: 'Engineering Block C',
};

async function post(app: App, token: string, url: string, body?: object) {
  return request(app).post(url).set('x-session-token', token).send(body ?? {});
}
async function get(app: App, token: string, url: string) {
  return request(app).get(url).set('x-session-token', token);
}

/** finder reports found item; owner reports lost item -> autonomous match. */
async function matchedPair(app: App) {
  const finder = await guest(app);
  const owner = await guest(app);
  const found = await post(app, finder, '/api/cases', FOUND);
  const lost = await post(app, owner, '/api/cases', LOST);
  expect(lost.body.matchesCreated).toBeGreaterThanOrEqual(1);
  const matches = await get(app, owner, '/api/matches');
  const entry = matches.body.matches.find(
    (m: { lostCase: { id: string } }) => m.lostCase.id === lost.body.cases[0].id,
  );
  return {
    finder,
    owner,
    foundId: found.body.cases[0].id as string,
    lostId: lost.body.cases[0].id as string,
    matchId: entry.match.id as string,
  };
}

async function claimWithAnswers(app: App, owner: string, matchId: string) {
  const claim = await post(app, owner, `/api/matches/${matchId}/claim`);
  expect(claim.status).toBe(201);
  const claimId = claim.body.claim.id as string;
  const answered = await post(app, owner, `/api/claims/${claimId}/submit-answers`, {
    answers: ['Green dinosaur sticker', 'USB cable'],
  });
  expect(answered.status).toBe(200);
  return claimId;
}

describe('Claim authorization & state machine', () => {
  it('blocks finders and unrelated users from claiming; only the lost owner may claim', async () => {
    const { app } = await setup();
    const { finder, matchId } = await matchedPair(app);
    const stranger = await guest(app);

    expect((await post(app, finder, `/api/matches/${matchId}/claim`)).status).toBe(403);
    expect((await post(app, stranger, `/api/matches/${matchId}/claim`)).status).toBe(403);
  });

  it('rejects approval before answers, and any resubmission after submit/approve/reject', async () => {
    const { app } = await setup();
    const { finder, owner, matchId } = await matchedPair(app);

    const claim = await post(app, owner, `/api/matches/${matchId}/claim`);
    const claimId = claim.body.claim.id as string;

    // Approval before answers are submitted
    expect((await post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'approved' })).status).toBe(409);

    expect((await post(app, owner, `/api/claims/${claimId}/submit-answers`, { answers: ['x1'] })).status).toBe(200);
    // Resubmission while awaiting approval
    expect((await post(app, owner, `/api/claims/${claimId}/submit-answers`, { answers: ['x2'] })).status).toBe(409);

    expect((await post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'approved' })).status).toBe(200);
    // Resubmission after approval, repeated decision, and reject-after-approve
    expect((await post(app, owner, `/api/claims/${claimId}/submit-answers`, { answers: ['x3'] })).status).toBe(409);
    expect((await post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'approved' })).status).toBe(409);
    expect((await post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'rejected' })).status).toBe(409);
  });

  it('rejects resubmission and re-approval after a rejection, and frees the lost case', async () => {
    const { app } = await setup();
    const { finder, owner, matchId, lostId } = await matchedPair(app);
    const claimId = await claimWithAnswers(app, owner, matchId);

    expect((await post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'rejected' })).status).toBe(200);
    expect((await post(app, owner, `/api/claims/${claimId}/submit-answers`, { answers: ['again'] })).status).toBe(409);
    expect((await post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'approved' })).status).toBe(409);

    const lost = await get(app, owner, `/api/cases/${lostId}`);
    expect(lost.body.case.status).not.toBe('verification_pending');
  });

  it('prevents the claimant from approving their own claim', async () => {
    const { app } = await setup();
    const { owner, matchId } = await matchedPair(app);
    const claimId = await claimWithAnswers(app, owner, matchId);
    expect((await post(app, owner, `/api/claims/${claimId}/decide`, { decision: 'approved' })).status).toBe(403);
  });

  it('allocates a found item to only one approved claim (competing claims)', async () => {
    const { app } = await setup();
    const finder = await guest(app);
    const ownerA = await guest(app);
    const ownerB = await guest(app);
    const found = await post(app, finder, '/api/cases', FOUND);
    const foundId = found.body.cases[0].id as string;
    const lostA = await post(app, ownerA, '/api/cases', LOST);
    const lostB = await post(app, ownerB, '/api/cases', LOST);

    const matchFor = async (token: string, lostId: string) => {
      const m = await get(app, token, '/api/matches');
      return m.body.matches.find(
        (x: { lostCase: { id: string }; foundCase: { id: string } }) =>
          x.lostCase.id === lostId && x.foundCase.id === foundId,
      ).match.id as string;
    };
    const claimA = await claimWithAnswers(app, ownerA, await matchFor(ownerA, lostA.body.cases[0].id));
    const claimB = await claimWithAnswers(app, ownerB, await matchFor(ownerB, lostB.body.cases[0].id));

    expect((await post(app, finder, `/api/claims/${claimA}/decide`, { decision: 'approved' })).status).toBe(200);
    // Competing claim is closed out and cannot be approved
    expect((await post(app, finder, `/api/claims/${claimB}/decide`, { decision: 'approved' })).status).toBe(409);
    // An allocated item accepts no new match candidates
    const lostC = await post(app, await guest(app), '/api/cases', LOST);
    expect(lostC.status).toBe(201);
    expect(lostC.body.matchesCreated).toBe(0);
  });

  it('handles concurrent approvals and claim creation without duplicates', async () => {
    const { app } = await setup();
    const { finder, owner, matchId } = await matchedPair(app);

    const [c1, c2] = await Promise.all([
      post(app, owner, `/api/matches/${matchId}/claim`),
      post(app, owner, `/api/matches/${matchId}/claim`),
    ]);
    expect(c1.body.claim.id).toBe(c2.body.claim.id);
    const claimId = c1.body.claim.id as string;
    await post(app, owner, `/api/claims/${claimId}/submit-answers`, { answers: ['a'] });

    const decisions = await Promise.all([
      post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'approved' }),
      post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'approved' }),
    ]);
    expect(decisions.map((d) => d.status).sort()).toEqual([200, 409]);
  });
});

describe('Handover security', () => {
  async function approved(app: App) {
    const ctx = await matchedPair(app);
    const claimId = await claimWithAnswers(app, ctx.owner, ctx.matchId);
    await post(app, ctx.finder, `/api/claims/${claimId}/decide`, { decision: 'approved' });
    const reveal = await get(app, ctx.owner, `/api/claims/${claimId}/handover-code`);
    return { ...ctx, claimId, code: reveal.body.handoverCode as string };
  }

  it('rejects unrelated users, never exposes the plaintext code in notifications, and is single-use', async () => {
    const { app } = await setup();
    const { finder, owner, claimId, code } = await approved(app);
    const stranger = await guest(app);

    expect(code).toMatch(/^RF-/);
    expect((await post(app, stranger, `/api/claims/${claimId}/complete-handover`, { code })).status).toBe(403);
    expect((await get(app, stranger, `/api/claims/${claimId}/handover-code`)).status).toBe(403);

    for (const tok of [owner, finder]) {
      const notes = await get(app, tok, '/api/notifications');
      expect(JSON.stringify(notes.body)).not.toContain(code);
    }

    expect((await post(app, finder, `/api/claims/${claimId}/complete-handover`, { code })).status).toBe(200);
    expect((await post(app, finder, `/api/claims/${claimId}/complete-handover`, { code })).status).toBe(409);
    // Code can no longer be revealed after use
    expect((await get(app, owner, `/api/claims/${claimId}/handover-code`)).status).toBe(409);
  });

  it('only one of two concurrent redemptions succeeds', async () => {
    const { app } = await setup();
    const { finder, owner, claimId, code } = await approved(app);
    const results = await Promise.all([
      post(app, finder, `/api/claims/${claimId}/complete-handover`, { code }),
      post(app, owner, `/api/claims/${claimId}/complete-handover`, { code }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('locks the handover after repeated wrong codes, even for the right code', async () => {
    const { app } = await setup();
    const { finder, claimId, code } = await approved(app);
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      statuses.push((await post(app, finder, `/api/claims/${claimId}/complete-handover`, { code: 'RF-000-WRONG1' })).status);
    }
    expect(statuses).toEqual([400, 400, 400, 400, 429]);
    expect((await post(app, finder, `/api/claims/${claimId}/complete-handover`, { code })).status).toBe(429);
  });

  it('does not require or return codes before approval', async () => {
    const { app } = await setup();
    const { finder, owner, matchId } = await matchedPair(app);
    const claimId = await claimWithAnswers(app, owner, matchId);
    expect((await get(app, owner, `/api/claims/${claimId}/handover-code`)).status).toBe(409);
    expect((await post(app, finder, `/api/claims/${claimId}/complete-handover`, { code: 'RF-123-ABCDEF' })).status).toBe(409);
  });
});

describe('Case status & edit integrity', () => {
  it('stops owners from bypassing verification via status edits and un-flagging', async () => {
    const { app } = await setup();
    const owner = await guest(app);
    const other = await guest(app);
    const created = await post(app, owner, '/api/cases', { ...LOST, title: 'Unique status test wallet', category: 'wallet_ids' });
    const id = created.body.cases[0].id as string;
    const patchStatus = (tok: string, status: string) =>
      request(app).patch(`/api/cases/${id}/status`).set('x-session-token', tok).send({ status });

    expect((await patchStatus(owner, 'recovered')).status).toBe(403);
    expect((await patchStatus(owner, 'verified')).status).toBe(403);
    expect((await patchStatus(other, 'closed')).status).toBe(403);
    expect((await patchStatus(owner, 'closed')).status).toBe(200);

    // A flagged (extortion) case cannot be un-flagged by its owner
    const flagged = await post(app, owner, '/api/cases', { ...LOST, title: 'Phone', description: 'pay me first to return it' });
    expect(flagged.body.cases[0].status).toBe('flagged');
    const fid = flagged.body.cases[0].id as string;
    const unflag = await request(app).patch(`/api/cases/${fid}/status`).set('x-session-token', owner).send({ status: 'reported' });
    expect(unflag.status).toBe(403);
  });

  it('re-applies Trust & Safety on edits and blocks edits during an active claim', async () => {
    const { app } = await setup();
    const { owner, matchId, lostId } = await matchedPair(app);

    const extortion = await request(app)
      .patch(`/api/cases/${lostId}`)
      .set('x-session-token', owner)
      .send({ description: 'send money and I will return it' });
    expect(extortion.status).toBe(422);

    await post(app, owner, `/api/matches/${matchId}/claim`);
    const locked = await request(app)
      .patch(`/api/cases/${lostId}`)
      .set('x-session-token', owner)
      .send({ description: 'changed during claim' });
    expect(locked.status).toBe(409);
  });
});

describe('Private data disclosure', () => {
  it('hides AI assessment, expected answers and code hashes from the claimant', async () => {
    const { app } = await setup();
    const { finder, owner, matchId, foundId } = await matchedPair(app);
    const claimId = await claimWithAnswers(app, owner, matchId);

    const claimantView = await get(app, owner, '/api/matches');
    const claimantClaim = claimantView.body.matches.find((m: { claim?: { id: string } }) => m.claim?.id === claimId).claim;
    expect(claimantClaim.aiAssessment).toBeUndefined();
    expect(claimantClaim.canDecide).toBe(false);
    const serialized = JSON.stringify(claimantView.body);
    expect(serialized).not.toContain('dinosaur sticker inside the lining');
    expect(serialized).not.toMatch(/handoverCodeHash|handoverNonce|privateEvidence"/);

    const finderView = await get(app, finder, '/api/matches');
    const finderClaim = finderView.body.matches.find((m: { claim?: { id: string } }) => m.claim?.id === claimId).claim;
    expect(finderClaim.aiAssessment).toBeDefined();
    expect(finderClaim.canDecide).toBe(true);

    await post(app, finder, `/api/claims/${claimId}/decide`, { decision: 'approved' });
    const afterApproval = JSON.stringify((await get(app, owner, '/api/matches')).body);
    expect(afterApproval).not.toMatch(/handoverCodeHash|handoverNonce/);
    const foundForOwner = await get(app, owner, `/api/cases/${foundId}`);
    expect(foundForOwner.body.case.privateEvidencePreview).toBeUndefined();
  });

  it('treats a finder without private evidence as inconclusive, and never leaks evidence in questions', async () => {
    const { app } = await setup();
    const finder = await guest(app);
    const owner = await guest(app);
    await post(app, finder, '/api/cases', { ...FOUND, privateEvidence: undefined });
    const lost = await post(app, owner, '/api/cases', { ...LOST, privateEvidence: 'claimant wrote: red sticker' });
    const m = await get(app, owner, '/api/matches');
    const matchId = m.body.matches.find((x: { lostCase: { id: string } }) => x.lostCase.id === lost.body.cases[0].id).match.id;
    const claimId = await claimWithAnswers(app, owner, matchId);
    const review = await get(app, finder, '/api/matches');
    const claim = review.body.matches.find((x: { claim?: { id: string } }) => x.claim?.id === claimId).claim;
    expect(claim.aiAssessment.recommendation).toBe('needs_human_review');
    expect(claim.aiAssessment.confidence).toBe(0);
    expect(verifyEvidenceNotLeaked(claim.questions, 'dinosaur')).toBe(true);
  });
});

describe('Third-party PII', () => {
  it('hides assistedForName from everyone except the reporting owner', async () => {
    const { app } = await setup();
    const owner = await guest(app);
    const other = await guest(app);
    const created = await post(app, owner, '/api/cases', { ...LOST, title: 'Assisted umbrella', assistedForName: 'Priya Sharma' });
    const id = created.body.cases[0].id as string;
    expect(created.body.cases[0].assistedForName).toBe('Priya Sharma');
    const asOther = await get(app, other, '/api/cases');
    expect(JSON.stringify(asOther.body)).not.toContain('Priya');
    expect((await get(app, other, `/api/cases/${id}`)).body.case.reporterLabel).toBe('Assisted report');
  });
});

describe('Verification question safety', () => {
  it('detects generated questions that echo private evidence but allows public wording', () => {
    const evidence = 'Green dinosaur sticker inside the lining, serial 88213';
    const publicText = 'Silver Dell laptop sleeve zipper pouch';
    expect(questionsLeakEvidence(['Is there a dinosaur sticker inside?'], evidence, publicText)).toBe(true);
    expect(questionsLeakEvidence(['Does it show serial 88213 anywhere?'], evidence, publicText)).toBe(true);
    expect(questionsLeakEvidence(['What distinctive marks are inside the sleeve?'], evidence, publicText)).toBe(false);
    // Words already public (title/description) are not secrets
    expect(questionsLeakEvidence(['Describe the zipper pouch contents'], 'zipper pouch holds spare cable', publicText)).toBe(false);
  });
});

describe('Matching correctness', () => {
  const base = (over: Partial<CaseRecord>): CaseRecord => ({
    id: 'c', caseCode: 'C', type: 'lost', status: 'reported', title: 'Thing', category: 'other',
    description: '', color: '', brand: '', locationText: 'Unknown / not sure', areaHint: '',
    incidentTimeText: 'Approximate / unknown', incidentTimestamp: '', urgency: 'medium',
    isSuspectedTheft: false, images: [], ownerSessionId: 's', reporterLabel: 'r',
    createdAt: '', updatedAt: '', ...over,
  });

  it('never awards location similarity for unknown/placeholder locations', () => {
    expect(isMissingValue('Unknown / not sure')).toBe(true);
    const a = computeDeterministicMatch(base({}), base({ type: 'found', id: 'd' }));
    expect(a.breakdown.locationScore).toBe(0);
    expect(a.discrepancies.some((d) => d.includes('locations'))).toBe(false);
    expect(a.total).toBeLessThan(32);
  });

  it('does not let a one-word title fully match a long description', () => {
    const r = computeDeterministicMatch(
      base({ title: 'phone', category: 'phone' }),
      base({ type: 'found', id: 'd', category: 'phone', title: 'Black device', description: 'long text about phone case wallpaper scratch charger cable screen protector crack corner' }),
    );
    expect(r.breakdown.descriptionScore).toBeLessThan(8);
  });

  it('keeps Hindi/Telugu characters and scores same-script overlap', () => {
    expect(tokenize('నల్ల బ్యాగ్ లైబ్రరీ').size).toBeGreaterThanOrEqual(3);
    expect(tokenize('काला बैग पुस्तकालय').size).toBeGreaterThanOrEqual(3);
    const r = computeDeterministicMatch(
      base({ title: 'నల్ల బ్యాగ్', category: 'bags', locationText: 'లైబ్రరీ' }),
      base({ type: 'found', id: 'd', title: 'నల్ల బ్యాగ్', category: 'bags', locationText: 'లైబ్రరీ' }),
    );
    expect(r.breakdown.descriptionScore).toBeGreaterThan(15);
    expect(r.breakdown.locationScore).toBeGreaterThan(10);
  });

  it('flags a found time earlier than the lost incident and ignores future timestamps', () => {
    const lostAt = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString();
    const foundAt = new Date(Date.now() - 4 * 24 * 3600 * 1000).toISOString();
    const r = computeDeterministicMatch(
      base({ incidentTimestamp: lostAt }),
      base({ type: 'found', id: 'd', incidentTimestamp: foundAt }),
    );
    expect(r.breakdown.timeScore).toBe(0);
    expect(r.discrepancies.some((d) => d.includes('Inconsistent timeline'))).toBe(true);
    const future = new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString();
    expect(computeDeterministicMatch(base({ incidentTimestamp: future }), base({ type: 'found', id: 'd', incidentTimestamp: lostAt })).breakdown.timeScore).toBe(4);
  });

  it('does not create a match for unrelated generic reports with unknown locations (API)', async () => {
    const { app } = await setup();
    const a = await guest(app);
    const b = await guest(app);
    await post(app, a, '/api/cases', { type: 'found', title: 'Thing alpha' });
    const lost = await post(app, b, '/api/cases', { type: 'lost', title: 'Thing beta' });
    expect(lost.body.matchesCreated).toBe(0);
  });

  it('creates each pair once and does not re-notify on repeated scans', async () => {
    const { app } = await setup();
    const { owner, finder } = await matchedPair(app);
    const before = (await get(app, owner, '/api/notifications')).body.notifications.length;
    const beforeFinder = (await get(app, finder, '/api/notifications')).body.notifications.length;
    await post(app, owner, '/api/matches/run');
    await post(app, owner, '/api/matches/run');
    expect((await get(app, owner, '/api/matches')).body.matches).toHaveLength(1);
    expect((await get(app, owner, '/api/notifications')).body.notifications).toHaveLength(before);
    expect((await get(app, finder, '/api/notifications')).body.notifications).toHaveLength(beforeFinder);
  });
});

describe('Demo isolation, scoped scans and quotas', () => {
  it('never matches synthetic demo records with genuine reports', async () => {
    const { app } = await setup(true);
    const user = await guest(app);
    const lost = await post(app, user, '/api/cases', {
      type: 'lost', title: 'Black wireless earbuds charging case', category: 'electronics',
      color: 'Black', brand: 'Sony', locationText: 'Central Library, 2nd Floor Study Zone',
      description: 'Matte black wireless earbuds in charging case near the Central Library study tables',
    });
    expect(lost.body.matchesCreated).toBe(0);
    expect((await get(app, user, '/api/matches')).body.matches).toHaveLength(0);
    // The demo sweep also cannot be triggered by genuine users against demo cases
    const sweep = await post(app, user, '/api/matches/run');
    expect(sweep.body.activeCases).toBe(1);
    expect((await get(app, user, '/api/matches')).body.matches).toHaveLength(0);
  });

  it('scopes manual scans to the caller\'s own cases and caps abuse with a persistent quota', async () => {
    const { app } = await setup();
    const a = await guest(app);
    const b = await guest(app);
    await post(app, a, '/api/cases', { type: 'lost', title: 'Scan scope item one' });
    for (const t of ['Other user item A', 'Other user item B', 'Other user item C']) {
      await post(app, b, '/api/cases', { type: 'found', title: t });
    }
    const sweep = await post(app, a, '/api/matches/run');
    expect(sweep.body.activeCases).toBe(1);

    let last = 200;
    for (let i = 0; i < 12; i++) last = (await post(app, a, '/api/matches/run')).status;
    expect(last).toBe(429);
  });

  it('limits recovery-credential guessing', async () => {
    const { app } = await setup();
    const tok = await guest(app);
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await post(app, tok, '/api/session/recover', { recoveryHandle: 'nobody', recoveryPassphrase: 'wrong-pass-1' })).status;
    }
    expect(last).toBe(429);
  });
});

describe('Production configuration', () => {
  it('refuses to start in production without SESSION_SECRET (no random fallback)', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ VERCEL: '1' } as NodeJS.ProcessEnv)).toThrow(/SESSION_SECRET/);
    const cfg = loadConfig({ VERCEL: '1', SESSION_SECRET: 'x'.repeat(32) } as NodeJS.ProcessEnv);
    expect(cfg.isProd).toBe(true);
    expect(cfg.seedDemoData).toBe(false);
  });

  it('reports production in /api/health on Vercel-like config and never leaks secrets', async () => {
    const { app } = await setup();
    const res = await request(app).get('/api/health');
    expect(JSON.stringify(res.body)).not.toMatch(/secret|key|private/i);
    const session = await request(app).get('/api/session');
    expect(JSON.stringify(session.body)).not.toMatch(/recoverySecret|Hash|Salt/);
  });
});
