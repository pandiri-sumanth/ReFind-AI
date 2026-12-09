import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { LocalStore } from './storage/localStore.js';

async function setupTestApp() {
  const storage = new LocalStore('', { inMemoryOnly: true, seedDemo: true });
  await storage.init();
  return createApp(storage);
}

describe('ReFind AI — M01 & M02 API Tests', () => {
  it('returns healthy status from /api/health', async () => {
    const app = await setupTestApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe('refind-ai');
    expect(res.body.storageMode).toBe('local');
  });

  it('issues guest session, creates a lost case with private evidence, and hides secrets from other sessions', async () => {
    const app = await setupTestApp();

    const sessRes = await request(app).get('/api/session');
    expect(sessRes.status).toBe(200);
    const ownerToken = sessRes.body.sessionToken as string;
    expect(ownerToken).toBeTruthy();

    const createRes = await request(app)
      .post('/api/cases')
      .set('x-session-token', ownerToken)
      .send({
        type: 'lost',
        title: 'Blue backpack with laptop',
        category: 'bags',
        description: 'Left near library',
        color: 'Navy blue',
        locationText: 'Central Library',
        privateEvidence: 'Sticker of a fox inside zip pocket',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.cases).toHaveLength(1);
    const createdCase = createRes.body.cases[0];
    expect(createdCase.isMine).toBe(true);
    expect(createdCase.hasPrivateEvidence).toBe(true);
    expect(createdCase.privateEvidencePreview).toBe('Sticker of a fox inside zip pocket');

    // Another guest session should NOT see privateEvidencePreview
    const otherSessRes = await request(app).post('/api/session/new-guest');
    const otherToken = otherSessRes.body.sessionToken as string;

    const listRes = await request(app)
      .get('/api/cases')
      .set('x-session-token', otherToken);
    expect(listRes.status).toBe(200);
    const foundCase = listRes.body.cases.find((c: { id: string }) => c.id === createdCase.id);
    expect(foundCase).toBeDefined();
    expect(foundCase.isMine).toBe(false);
    expect(foundCase.hasPrivateEvidence).toBe(true);
    expect(foundCase.privateEvidencePreview).toBeUndefined();
    expect(foundCase.privateEvidence).toBeUndefined();
  });

  it('flags duplicate cases and creates persistent notifications', async () => {
    const app = await setupTestApp();
    const sessRes = await request(app).get('/api/session');
    const token = sessRes.body.sessionToken as string;

    const payload = {
      type: 'found',
      title: 'Silver house keys',
      category: 'keys',
      locationText: 'Bus Stand Gate 2',
    };

    const first = await request(app).post('/api/cases').set('x-session-token', token).send(payload);
    expect(first.status).toBe(201);
    expect(first.body.cases[0].status).toBe('reported');

    const second = await request(app).post('/api/cases').set('x-session-token', token).send(payload);
    expect(second.status).toBe(201);
    expect(second.body.cases[0].status).toBe('flagged');
    expect(second.body.cases[0].duplicateOfCaseId).toBe(first.body.cases[0].id);

    const notifRes = await request(app).get('/api/notifications').set('x-session-token', token);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.notifications.length).toBe(2);
    expect(notifRes.body.unreadCount).toBe(2);
  });

  it('supports alternative account recovery without OTPs', async () => {
    const app = await setupTestApp();
    const sess1 = await request(app).get('/api/session');
    const token1 = sess1.body.sessionToken as string;

    await request(app)
      .post('/api/session/recovery-credential')
      .set('x-session-token', token1)
      .send({
        recoveryHandle: 'maya.student',
        recoveryPassphrase: 'correct-horse-battery',
        displayName: 'Maya',
      });

    await request(app)
      .post('/api/cases')
      .set('x-session-token', token1)
      .send({
        type: 'lost',
        title: 'Prescription glasses in brown case',
        category: 'accessories',
      });

    // Simulate a second device recovering access
    const recoverRes = await request(app)
      .post('/api/session/recover')
      .send({
        recoveryHandle: 'maya.student',
        recoveryPassphrase: 'correct-horse-battery',
      });

    expect(recoverRes.status).toBe(200);
    expect(recoverRes.body.session.mode).toBe('recovered');
    const recoveredToken = recoverRes.body.sessionToken as string;

    const myCasesRes = await request(app)
      .get('/api/cases?mine=true')
      .set('x-session-token', recoveredToken);
    expect(myCasesRes.status).toBe(200);
    expect(myCasesRes.body.cases).toHaveLength(1);
    expect(myCasesRes.body.cases[0].title).toBe('Prescription glasses in brown case');
  });
});
