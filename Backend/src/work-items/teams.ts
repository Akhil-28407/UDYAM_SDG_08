import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService, isDuplicateKey } from '../database/db.service';
import type { ClientBrief, WorkItem } from '../database/models';

/**
 * Create a team workspace for a brief: next free team code (`CLIENTCODE-Tn`, unique index), the brief's
 * acceptance criteria and milestone plan copied in, and the brief version recorded as the agreed scope.
 */
export async function createTeam(db: DbService, brief: ClientBrief, memberIds: string[] = []) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const n = (await db.workItems.countDocuments({ briefId: brief.id })) + 1 + attempt;
    try {
      return await db.create<WorkItem>(db.workItems, {
        briefId: brief.id,
        teamCode: `${brief.clientCode}-T${n}`,
        status: 'in_progress',
        scopeVersion: brief.version,
        criteria: brief.acceptanceCriteria.map((label, i) => ({ id: `c${i + 1}`, label, met: false })),
        memberIds,
        milestones: brief.milestoneTemplate.map((m, i) => ({ _id: randomUUID(), position: i, title: m.title, dueDate: m.dueDate, state: 'pending', evidenceUrl: null, completedAt: null })),
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error; // code taken by a concurrent request: try the next number
    }
  }
  throw new ConflictException('Could not allocate a team code. Please try again.');
}
