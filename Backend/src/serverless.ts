/**
 * Vercel serverless entry: one Nest app per warm function instance (cached across invocations,
 * including its MongoDB connection). Vercel routes every /api/* request here (see vercel.json).
 */
import './env';
import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';
import { createApp } from './bootstrap';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;
let ready: Promise<Handler> | null = null;

async function init(): Promise<Handler> {
  const server = express();
  const app = await createApp(new ExpressAdapter(server));
  await app.init();
  return server as unknown as Handler;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    ready ??= init();
    (await ready)(req, res);
  } catch (error) {
    ready = null; // let the next request retry a failed cold start (e.g. database briefly unreachable)
    console.error('UDYAM API failed to start', error);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ statusCode: 503, error: 'Service Unavailable', message: 'The service is starting up or misconfigured. Please try again shortly.' }));
  }
}
