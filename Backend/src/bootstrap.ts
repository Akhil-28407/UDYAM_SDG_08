import { INestApplication, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { AbstractHttpAdapter } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { validationPipe } from './common/validation';

/** Public URL of the deployment: APP_URL, else the Vercel production/deployment URL, else local dev. */
export function appUrl() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return host ? `https://${host}` : 'http://localhost:5173';
}

/** Shared HTTP setup for the server, the Vercel function and the e2e tests. */
export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  // Behind a reverse proxy (nginx, Docker, Vercel), use the real client IP for rate limiting.
  if (process.env.TRUST_PROXY === 'true' || process.env.VERCEL) (app.getHttpAdapter().getInstance() as { set: (k: string, v: unknown) => void }).set('trust proxy', 1);
  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalPipes(validationPipe);
  app.useGlobalFilters(new AllExceptionsFilter());
  const origins = (process.env.CORS_ORIGINS ?? appUrl()).split(',').map(s => s.trim()).filter(Boolean);
  app.enableCors({ origin: origins, credentials: true });
  return app;
}

/** Refuse to start a production deployment with an unsafe configuration. */
export function assertProductionConfig() {
  if (process.env.NODE_ENV !== 'production') return;
  const secret = process.env.JWT_SECRET ?? '';
  if (secret.length < 32 || secret.startsWith('change-me')) throw new Error('Set a strong JWT_SECRET (32+ random characters, e.g. `openssl rand -hex 32`) before running in production.');
  if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI before running in production.');
}

/** Build the Nest application (optionally on a provided HTTP adapter) with docs. */
export async function createApp(adapter?: AbstractHttpAdapter) {
  assertProductionConfig();
  const { AppModule } = await import('./app.module');
  const app = adapter ? await NestFactory.create(AppModule, adapter, { bufferLogs: false }) : await NestFactory.create(AppModule);
  configureApp(app);
  if (process.env.API_DOCS !== 'false') {
    const docs = new DocumentBuilder()
      .setTitle('UDYAM API')
      .setDescription('Skills-to-Portfolio and Client Delivery Platform — briefs, teams, milestones, reviews, portfolio and verified opportunities.')
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth('udyam_session')
      .build();
    try {
      SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, docs));
    } catch (error) {
      Logger.warn(`API docs disabled: ${(error as Error).message}`, 'Bootstrap');
    }
  }
  return app;
}
