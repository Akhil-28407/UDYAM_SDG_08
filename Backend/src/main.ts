import './env';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap';

async function bootstrap() {
  const app = await createApp();
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  Logger.log(`UDYAM API listening on http://localhost:${port}/api  ·  docs: http://localhost:${port}/api/docs`, 'Bootstrap');
}
bootstrap();
