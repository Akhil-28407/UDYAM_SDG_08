import { Injectable } from '@nestjs/common';
import { DbService } from '../database/db.service';
import type { User } from '../database/models';

@Injectable()
export class AuditService {
  constructor(private readonly db: DbService) {}

  /** Append-only change trail: who did what to which record and when. Never stores secrets or free text. */
  async record(actor: Pick<User, 'id' | 'role'> | null, action: string, entity: string, entityId: string | null, meta?: Record<string, unknown>) {
    await this.db.auditLogs.create({ actorId: actor?.id ?? null, actorRole: actor?.role ?? null, action, entity, entityId, meta: meta ?? null });
  }
}
