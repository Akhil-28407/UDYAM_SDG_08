import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { runMigrations } from './migrations';

/** Applies pending schema migrations once the connection is open; other services await `ready`. */
@Injectable()
export class MigrationsService {
  private readonly logger = new Logger('Migrations');
  readonly ready: Promise<string[]>;

  constructor(@InjectConnection() private readonly connection: Connection) {
    this.ready = (process.env.MIGRATE_ON_START ?? 'true') === 'true'
      ? this.connection.asPromise().then(c => runMigrations(c, msg => this.logger.log(msg)))
      : Promise.resolve([]);
    this.ready.catch(error => this.logger.error(`Migration failed: ${(error as Error).message}`));
  }
}
