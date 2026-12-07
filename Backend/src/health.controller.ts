import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Public } from './common/decorators';
import { MailService } from './mail/mail.service';

@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection, private readonly mail: MailService) {}

  /** Uptime/readiness check: pings MongoDB. Never exposes connection strings or credentials. */
  @Public() @Get()
  async health() {
    try {
      await this.connection.db!.admin().ping();
    } catch {
      throw new ServiceUnavailableException('Database unavailable.');
    }
    return { status: 'ok', database: 'mongodb', mail: this.mail.isConsoleMode ? 'console' : 'smtp', time: new Date() };
  }
}
