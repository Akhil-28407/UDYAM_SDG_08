// Each run uses its own throwaway MongoDB database, dropped afterwards (never the dev `udyam` database).
process.env.MONGODB_URI = `${(process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017').replace(/\/$/, '')}/udyam_e2e_${process.pid}_${Date.now()}`;
process.env.SMTP_HOST = '';
process.env.GMAIL_USER = '';
process.env.GMAIL_PASS = '';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.OTP_RESEND_SECONDS = '0';
process.env.OTP_RATE_LIMIT = '100';
process.env.PREVIEW_LOGIN = 'true';
process.env.PREVIEW_LOGIN_DOMAIN = 'test.local';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { MailService } from '../src/mail/mail.service';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

const in30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const in10 = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);

describe('UDYAM API (e2e)', () => {
  let app: INestApplication;
  const codes = new Map<string, string>();
  const tokens: Record<string, string> = {};
  const api = () => request(app.getHttpServer());
  const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

  async function signIn(email: string) {
    await api().post('/api/auth/otp/request').send({ email }).expect(200);
    const res = await api().post('/api/auth/otp/verify').send({ email, code: codes.get(email) }).expect(200);
    expect(res.headers['set-cookie']?.[0]).toMatch(/udyam_session=.*HttpOnly/);
    return res.body.token as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    jest.spyOn(moduleRef.get(MailService), 'sendOtp').mockImplementation(async (to: string, code: string) => { codes.set(to, code); });
    jest.spyOn(moduleRef.get(MailService), 'notify').mockImplementation(() => undefined);
  });
  afterAll(async () => {
    const connection = app.get<Connection>(getConnectionToken());
    if (connection.db?.databaseName.startsWith('udyam_e2e_')) await connection.dropDatabase();
    await app.close();
  });

  describe('preview logins (dev only)', () => {
    it('lists demo accounts and signs in without an OTP', async () => {
      const list = await api().get('/api/auth/preview').expect(200);
      expect(list.body.enabled).toBe(true);
      expect(list.body.accounts.map((a: { email: string }) => a.email)).toContain('admin@test.local');
      const res = await api().post('/api/auth/preview/login').send({ email: 'admin@test.local' }).expect(200);
      expect(res.headers['set-cookie']?.[0]).toMatch(/udyam_session=.*HttpOnly/);
      const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
      expect(me.body.user.role).toBe('admin');
    });

    it('refuses accounts outside the demo domain and unknown accounts', async () => {
      await api().post('/api/auth/preview/login').send({ email: 'someone@kluniversity.in' }).expect(403);
      await api().post('/api/auth/preview/login').send({ email: 'ghost@test.local' }).expect(404);
    });

    it('is switched off in production', async () => {
      process.env.NODE_ENV = 'production';
      try {
        const list = await api().get('/api/auth/preview').expect(200);
        expect(list.body).toEqual({ enabled: false, accounts: [] });
        await api().post('/api/auth/preview/login').send({ email: 'admin@test.local' }).expect(404);
      } finally {
        process.env.NODE_ENV = 'test';
      }
    });

    it('can be kept on in production only with the explicit second switch, still limited to demo accounts', async () => {
      process.env.NODE_ENV = 'production';
      process.env.PREVIEW_LOGIN_ALLOW_PRODUCTION = 'true';
      try {
        const list = await api().get('/api/auth/preview').expect(200);
        expect(list.body.enabled).toBe(true);
        await api().post('/api/auth/preview/login').send({ email: 'admin@test.local' }).expect(200);
        await api().post('/api/auth/preview/login').send({ email: 'someone@kluniversity.in' }).expect(403);
        const otp = await api().post('/api/auth/otp/request').send({ email: 'student@udyam.test' }).expect(400);
        expect(otp.body.fields.email).toMatch(/preview logins/);
      } finally {
        process.env.NODE_ENV = 'test';
        delete process.env.PREVIEW_LOGIN_ALLOW_PRODUCTION;
      }
    });
  });

  describe('email OTP authentication', () => {
    it('rejects an invalid email (T02)', async () => {
      const res = await api().post('/api/auth/otp/request').send({ email: 'not-an-email' }).expect(400);
      expect(res.body.fields.email).toBeDefined();
    });

    it('rejects a wrong code and counts attempts', async () => {
      await api().post('/api/auth/otp/request').send({ email: 'x@test.local' }).expect(200);
      const wrong = codes.get('x@test.local') === '000000' ? '111111' : '000000';
      const res = await api().post('/api/auth/otp/verify').send({ email: 'x@test.local', code: wrong }).expect(400);
      expect(res.body.fields.code).toMatch(/attempts? left/);
    });

    it('a code cannot be reused', async () => {
      tokens.student = await signIn('student@test.local');
      await api().post('/api/auth/otp/verify').send({ email: 'student@test.local', code: codes.get('student@test.local') }).expect(400);
    });

    it('new users must finish onboarding before using the app', async () => {
      const me = await api().get('/api/auth/me').set(as('student')).expect(200);
      expect(me.body.user.status).toBe('onboarding');
      await api().get('/api/dashboard').set(as('student')).expect(403);
      const res = await api().post('/api/auth/onboarding').set(as('student')).send({ name: 'Test Student', role: 'student' }).expect(201);
      expect(res.body.user.status).toBe('active');
    });

    it('staff roles stay pending until an admin approves (least privilege)', async () => {
      tokens.partner = await signIn('partner@test.local');
      tokens.reviewer = await signIn('reviewer@test.local');
      tokens.admin = await signIn('admin@test.local');
      const p = await api().post('/api/auth/onboarding').set(as('partner')).send({ name: 'Client Rep', role: 'partner', organization: 'Test Org' }).expect(201);
      const r = await api().post('/api/auth/onboarding').set(as('reviewer')).send({ name: 'Rev Iewer', role: 'reviewer' }).expect(201);
      expect(p.body.user.status).toBe('pending');
      await api().post('/api/briefs').set(as('partner')).send({}).expect(403);
      await api().post(`/api/users/${p.body.user.id}/approve`).set(as('student')).expect(403);
      await api().post(`/api/users/${p.body.user.id}/approve`).set(as('admin')).expect(200);
      await api().post(`/api/users/${r.body.user.id}/approve`).set(as('admin')).expect(200);
    });
  });

  describe('brief → team → milestones → review → portfolio', () => {
    let briefId: string, workItemId: string, applicationId: string;

    it('validates and creates a draft brief (T01/T02)', async () => {
      const bad = await api().post('/api/briefs').set(as('partner')).send({ title: 'x' }).expect(400);
      expect(bad.body.fields.title).toBeDefined();
      const reviewers = await api().get('/api/users/reviewers').set(as('partner')).expect(200);
      const res = await api().post('/api/briefs').set(as('partner')).send({
        title: 'Inventory tracker for a cooperative', organization: 'Test Org', clientCode: 'TST-01',
        problem: 'Orders are tracked in notebooks and messages, so deadlines are missed.', scope: 'Stock in/out and order status only.',
        deliverable: 'Deployed web app and handover guide', skills: ['React'], acceptanceCriteria: ['Stock can be recorded on a phone'],
        milestoneTemplate: [{ title: 'Prototype', dueDate: in10 }], commitment: 'stipend', effortHours: 20, teamSize: 2,
        dueDate: in30, applyBy: in10, confidentiality: 'public', reviewerId: reviewers.body[0].id,
      }).expect(201);
      briefId = res.body.id;
      expect(res.body.status).toBe('draft');
    });

    it('drafts are invisible to the public and students cannot apply (T03)', async () => {
      await api().get(`/api/briefs/${briefId}`).expect(404);
      await api().post(`/api/briefs/${briefId}/applications`).set(as('student')).send({ motivation: 'x'.repeat(50), consentToShare: true }).expect(404);
    });

    it('only an admin can publish a submitted brief', async () => {
      await api().post(`/api/briefs/${briefId}/submit`).set(as('partner')).expect(200);
      await api().post(`/api/briefs/${briefId}/moderate`).set(as('partner')).send({ decision: 'approve' }).expect(403);
      const res = await api().post(`/api/briefs/${briefId}/moderate`).set(as('admin')).send({ decision: 'approve' }).expect(200);
      expect(res.body.status).toBe('published');
      const list = await api().get('/api/briefs').expect(200);
      expect(list.body.items.map((b: { id: string }) => b.id)).toContain(briefId);
    });

    it('student applies once; duplicates are rejected (T05)', async () => {
      await api().post(`/api/briefs/${briefId}/applications`).set(as('student')).send({ motivation: 'I will interview the users first and build a phone-first form.', consentToShare: false }).expect(400);
      const res = await api().post(`/api/briefs/${briefId}/applications`).set(as('student')).send({ motivation: 'I will interview the users first and build a phone-first form.', consentToShare: true }).expect(201);
      applicationId = res.body.id;
      await api().post(`/api/briefs/${briefId}/applications`).set(as('student')).send({ motivation: 'I will interview the users first and build a phone-first form.', consentToShare: true }).expect(409);
    });

    it('assigned reviewer accepts and a team workspace is created', async () => {
      await api().post(`/api/applications/${applicationId}/decision`).set(as('partner')).send({ decision: 'accept' }).expect(403);
      const res = await api().post(`/api/applications/${applicationId}/decision`).set(as('reviewer')).send({ decision: 'accept' }).expect(200);
      workItemId = res.body.workItemId;
      await api().post(`/api/applications/${applicationId}/decision`).set(as('reviewer')).send({ decision: 'accept' }).expect(409);
    });

    it('cannot submit until milestones have evidence and criteria are met', async () => {
      await api().post(`/api/work-items/${workItemId}/submit`).set(as('student')).expect(400);
      const detail = await api().get(`/api/work-items/${workItemId}`).set(as('student')).expect(200);
      const m = detail.body.milestoneList[0];
      await api().patch(`/api/work-items/${workItemId}/milestones/${m.id}`).set(as('student')).send({ state: 'completed' }).expect(400);
      await api().patch(`/api/work-items/${workItemId}/milestones/${m.id}`).set(as('student')).send({ evidenceUrl: 'javascript:alert(1)' }).expect(400);
      await api().patch(`/api/work-items/${workItemId}/milestones/${m.id}`).set(as('student')).send({ evidenceUrl: 'https://github.com/x/y', state: 'completed' }).expect(200);
      await api().patch(`/api/work-items/${workItemId}/criteria/c1`).set(as('student')).send({ met: true }).expect(200);
      await api().patch(`/api/work-items/${workItemId}`).set(as('student')).send({ deliverableUrl: 'https://example.org/app' }).expect(200);
      const res = await api().post(`/api/work-items/${workItemId}/submit`).set(as('student')).expect(200);
      expect(res.body.status).toBe('in_review');
    });

    it('other users cannot see the project (T03)', async () => {
      const outsider = await signIn('outsider@test.local');
      await api().post('/api/auth/onboarding').set({ Authorization: `Bearer ${outsider}` }).send({ name: 'Out Sider', role: 'student' }).expect(201);
      await api().get(`/api/work-items/${workItemId}`).set({ Authorization: `Bearer ${outsider}` }).expect(404);
    });

    it('reviewer cannot accept with unmet criteria, then accepts', async () => {
      await api().post(`/api/work-items/${workItemId}/reviews`).set(as('reviewer')).send({ decision: 'accepted', feedback: 'Looks good overall, thanks for the work.', criteria: [{ id: 'c1', met: false }] }).expect(400);
      const res = await api().post(`/api/work-items/${workItemId}/reviews`).set(as('reviewer')).send({ decision: 'accepted', feedback: 'Meets every agreed criterion; the client tested it on a phone.', criteria: [{ id: 'c1', met: true }], rating: 5 }).expect(201);
      expect(res.body.status).toBe('accepted');
    });

    it('portfolio stays private until the owner consents', async () => {
      const created = await api().post('/api/portfolio').set(as('student')).send({ workItemId, title: 'Cooperative inventory tracker', summary: 'Built a phone-first stock tracker that replaced notebook tracking for the cooperative.' }).expect(201);
      expect(created.body.publicStatus).toBe('private');
      await api().get(`/api/portfolio/public/${created.body.slug}`).expect(404);
      await api().post(`/api/portfolio/${created.body.id}/publish`).set(as('student')).send({ consent: false, consentVersion: 'portfolio-consent-v1' }).expect(400);
      await api().post(`/api/portfolio/${created.body.id}/publish`).set(as('student')).send({ consent: true, consentVersion: 'portfolio-consent-v1' }).expect(201);
      const pub = await api().get(`/api/portfolio/public/${created.body.slug}`).expect(200);
      expect(pub.body.verification.reviewer.name).toBe('Rev Iewer');
      expect(JSON.stringify(pub.body)).not.toContain('@test.local');
    });

    it('dashboard insights are scoped to the user and reconcile with activity', async () => {
      const mine = await api().get('/api/dashboard').set(as('student')).expect(200);
      expect(mine.body.insights.activity).toHaveLength(7);
      expect(mine.body.insights.breakdown.accepted).toBe(1);
      const today = mine.body.insights.activity[6];
      expect(today.milestones).toBeGreaterThanOrEqual(1);
      expect(today.reviews).toBeGreaterThanOrEqual(1);
      const fresh = await signIn('fresh@test.local');
      await api().post('/api/auth/onboarding').set({ Authorization: `Bearer ${fresh}` }).send({ name: 'Fresh Student', role: 'student' }).expect(201);
      const other = await api().get('/api/dashboard').set({ Authorization: `Bearer ${fresh}` }).expect(200);
      expect(other.body.insights.breakdown.accepted).toBe(0);
      expect(other.body.insights.recent).toHaveLength(0);
    });

    it('admin exports and stats reconcile with records (T07)', async () => {
      const stats = await api().get('/api/admin/stats').set(as('admin')).expect(200);
      expect(stats.body.outcomes.deliverablesAccepted).toBe(1);
      const csv = await api().get('/api/admin/export/work-items').set(as('admin')).expect(200);
      expect(csv.text.split('\n')).toHaveLength(2);
      expect(csv.text).not.toContain('@');
      await api().get('/api/admin/stats').set(as('student')).expect(403);
    });
  });

  describe('verified opportunity directory', () => {
    it('authors cannot self-verify; stale listings are flagged (T04)', async () => {
      const o = await api().post('/api/opportunities').set(as('partner')).send({ title: 'Data analyst intern', organization: 'Test Org', type: 'internship', details: 'A six-month internship working on dashboards for operations.', officialUrl: 'https://example.org/jobs/1' }).expect(201);
      expect((await api().get('/api/opportunities').expect(200)).body.total).toBe(0);
      await api().post(`/api/opportunities/${o.body.id}/verify`).set(as('partner')).send({ reviewDue: in30, note: 'Checked the careers page' }).expect(403);
      const v = await api().post(`/api/opportunities/${o.body.id}/verify`).set(as('reviewer')).send({ reviewDue: in30, note: 'Checked the official careers page' }).expect(200);
      expect(v.body.stale).toBe(false);
      await api().post(`/api/opportunities/${o.body.id}/interest`).set(as('student')).send({ status: 'applied', consentToTrack: false }).expect(400);
      const manage = await api().get('/api/opportunities/manage').set(as('reviewer')).expect(200);
      expect(manage.body[0].engagement.applied).toBe(0);
    });
  });
});
