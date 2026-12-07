/* Shared e2e harness: a fresh Nest app on its own throwaway MongoDB database, with OTP emails captured. */
import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Connection } from 'mongoose';
import request from 'supertest';

export function configureTestEnv(tag: string) {
  const base = (process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017').replace(/\/$/, '');
  process.env.MONGODB_URI = `${base}/udyam_e2e_${tag}_${process.pid}_${Date.now()}`;
  process.env.SMTP_HOST = '';
  process.env.GMAIL_USER = '';
  process.env.GMAIL_PASS = '';
  process.env.JWT_SECRET = 'test-secret';
  process.env.ADMIN_EMAIL = 'admin@bp.local';
  process.env.OTP_RESEND_SECONDS = '0';
  process.env.OTP_RATE_LIMIT = '100';
  process.env.PREVIEW_LOGIN = 'false';
  process.env.NODE_ENV = 'test';
}

export async function createHarness() {
  // Imported lazily so the env above is in place before modules read it.
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/bootstrap');
  const { MailService } = await import('../src/mail/mail.service');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app: INestApplication = configureApp(moduleRef.createNestApplication({ logger: false }));
  await app.init();
  const codes = new Map<string, string>();
  jest.spyOn(moduleRef.get(MailService), 'sendOtp').mockImplementation(async (to: string, code: string) => { codes.set(to, code); });
  jest.spyOn(moduleRef.get(MailService), 'notify').mockImplementation(() => undefined);
  const connection = app.get<Connection>(getConnectionToken());
  const api = () => request(app.getHttpServer());
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

  async function signIn(email: string) {
    await api().post('/api/auth/otp/request').send({ email }).expect(200);
    const res = await api().post('/api/auth/otp/verify').send({ email, code: codes.get(email) }).expect(200);
    return res.body as { token: string; user: { id: string; status: string } };
  }

  /** Sign in and onboard a user; staff roles are approved by the admin. */
  async function join(key: string, role: 'student' | 'partner' | 'reviewer', name: string) {
    const email = `${key}@bp.local`;
    const { token } = await signIn(email);
    tokens[key] = token;
    const res = await api().post('/api/auth/onboarding').set(as(key)).send({ name, role, organization: `${name} Org` }).expect(201);
    ids[key] = res.body.user.id;
    if (role !== 'student') await api().post(`/api/users/${ids[key]}/approve`).set(as('admin')).expect(200);
  }

  async function teardown() {
    if (connection.db?.databaseName.startsWith('udyam_e2e_')) await connection.dropDatabase();
    await app.close();
  }

  return { app, api, codes, tokens, ids, as, signIn, join, connection, teardown };
}

export const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
