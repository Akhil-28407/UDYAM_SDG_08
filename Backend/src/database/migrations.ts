/**
 * Versioned schema migrations for MongoDB. Each migration runs once and is recorded in the `migrations`
 * collection, so the schema (collections, JSON-schema validators, indexes) is reproducible and reviewable.
 * Run with `npm run migrate`; the API also applies pending migrations on start (MIGRATE_ON_START=true).
 */
import type { Connection } from 'mongoose';
import type { Db } from 'mongodb';
import {
  APPLICATION_STATUSES, BRIEF_STATUSES, COMMITMENTS, CONFIDENTIALITY, MILESTONE_STATES, OPPORTUNITY_STATUSES, OPPORTUNITY_TYPES,
  PORTFOLIO_STATUSES, REVIEW_DECISIONS, ROLES, USER_STATUSES, WORK_STATUSES,
} from '../common/enums';

interface Migration { id: string; description: string; up: (db: Db) => Promise<void> }

const s = { bsonType: 'string' };
const sOrNull = { bsonType: ['string', 'null'] };
const dateOrNull = { bsonType: ['date', 'null'] };
const ymd = { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const url = { bsonType: 'string', pattern: '^https?://' };
const urlOrNull = { bsonType: ['string', 'null'], pattern: '^https?://' };
const oneOf = (values: readonly string[]) => ({ enum: [...values] });
const strings = { bsonType: 'array', items: s };

/** Collection validators: required fields, enums and formats are enforced by the database as well as the API. */
const VALIDATORS: Record<string, object> = {
  users: { $jsonSchema: { bsonType: 'object', required: ['email', 'role', 'status'], properties: { email: s, role: oneOf(ROLES), status: oneOf(USER_STATUSES) } } },
  client_briefs: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['title', 'clientCode', 'problem', 'scope', 'acceptanceCriteria', 'dueDate', 'applyBy', 'confidentiality', 'status', 'ownerId'],
      properties: {
        title: s, clientCode: s, problem: s, scope: s, acceptanceCriteria: strings, dueDate: ymd, applyBy: ymd,
        confidentiality: oneOf(CONFIDENTIALITY), status: oneOf(BRIEF_STATUSES), commitment: oneOf(COMMITMENTS), ownerId: s, reviewerId: sOrNull,
      },
    },
  },
  applications: { $jsonSchema: { bsonType: 'object', required: ['briefId', 'studentId', 'status'], properties: { briefId: s, studentId: s, status: oneOf(APPLICATION_STATUSES), workItemId: sOrNull } } },
  work_items: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['briefId', 'teamCode', 'status', 'memberIds', 'milestones', 'criteria'],
      properties: {
        briefId: s, teamCode: s, status: oneOf(WORK_STATUSES), memberIds: strings, deliverableUrl: urlOrNull,
        milestones: {
          bsonType: 'array',
          items: { bsonType: 'object', required: ['_id', 'title', 'dueDate', 'state'], properties: { _id: s, title: s, dueDate: ymd, state: oneOf(MILESTONE_STATES), evidenceUrl: urlOrNull, completedAt: dateOrNull } },
        },
      },
    },
  },
  reviews: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['workItemId', 'reviewerId', 'reviewerRole', 'decision', 'feedback', 'reviewedAt'],
      properties: { workItemId: s, reviewerId: s, reviewerRole: s, decision: oneOf(REVIEW_DECISIONS), feedback: { bsonType: 'string', minLength: 10 }, reviewedAt: { bsonType: 'date' } },
    },
  },
  portfolio_items: {
    $and: [
      { $jsonSchema: { bsonType: 'object', required: ['workItemId', 'ownerId', 'publicStatus', 'slug'], properties: { workItemId: s, ownerId: s, publicStatus: oneOf(PORTFOLIO_STATUSES), consentVersion: sOrNull, sanitizedUrl: urlOrNull, publishedAt: dateOrNull } } },
      // Private until consent: a public item must carry a consent version.
      { $or: [{ publicStatus: 'private' }, { consentVersion: { $type: 'string' } }] },
    ],
  },
  opportunities: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['title', 'officialUrl', 'type', 'reviewDue', 'status'],
      properties: { title: s, officialUrl: url, type: oneOf(OPPORTUNITY_TYPES), reviewDue: ymd, status: oneOf(OPPORTUNITY_STATUSES), verifiedAt: dateOrNull },
    },
  },
};

const COLLECTIONS = ['users', 'otp_codes', 'client_briefs', 'applications', 'work_items', 'check_ins', 'reviews', 'portfolio_items', 'opportunities', 'opportunity_interests', 'notifications', 'audit_logs'];

export const MIGRATIONS: Migration[] = [
  {
    id: '001-collections-and-validators',
    description: 'Create collections with JSON-schema validators for the core entities.',
    async up(db) {
      const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
      for (const name of COLLECTIONS) {
        const validator = VALIDATORS[name];
        const options = { validator, validationLevel: 'strict', validationAction: 'error' };
        if (!existing.has(name)) {
          try {
            await db.createCollection(name, validator ? (options as object) : {});
            continue;
          } catch (error) {
            if ((error as { code?: number }).code !== 48) throw error; // 48 = NamespaceExists (created concurrently)
          }
        }
        if (validator) await db.command({ collMod: name, ...options });
      }
    },
  },
  {
    id: '002-indexes',
    description: 'Unique constraints, lookup indexes and TTL clean-up of expired sign-in codes.',
    async up(db) {
      await db.collection('users').createIndexes([{ key: { email: 1 }, unique: true }, { key: { role: 1, status: 1 } }]);
      // Expired one-time codes are removed a day after expiry (minimum retention).
      await db.collection('otp_codes').createIndexes([{ key: { email: 1, createdAt: -1 } }, { key: { expiresAt: 1 }, expireAfterSeconds: 86_400 }]);
      await db.collection('client_briefs').createIndexes([{ key: { status: 1, publishedAt: -1 } }, { key: { ownerId: 1 } }, { key: { reviewerId: 1 } }]);
      await db.collection('applications').createIndexes([{ key: { briefId: 1, studentId: 1 }, unique: true }, { key: { studentId: 1 } }]);
      await db.collection('work_items').createIndexes([{ key: { teamCode: 1 }, unique: true }, { key: { briefId: 1 } }, { key: { memberIds: 1 } }]);
      await db.collection('check_ins').createIndexes([{ key: { workItemId: 1, createdAt: -1 } }]);
      await db.collection('reviews').createIndexes([{ key: { workItemId: 1, reviewedAt: -1 } }]);
      await db.collection('portfolio_items').createIndexes([{ key: { workItemId: 1, ownerId: 1 }, unique: true }, { key: { slug: 1 }, unique: true }, { key: { publicStatus: 1, publishedAt: -1 } }]);
      await db.collection('opportunities').createIndexes([{ key: { status: 1, verifiedAt: -1 } }]);
      await db.collection('opportunity_interests').createIndexes([{ key: { opportunityId: 1, userId: 1 }, unique: true }]);
      await db.collection('notifications').createIndexes([{ key: { userId: 1, createdAt: -1 } }]);
      await db.collection('audit_logs').createIndexes([{ key: { createdAt: -1 } }, { key: { entity: 1, createdAt: -1 } }, { key: { actorId: 1 } }]);
    },
  },
];

/** Apply pending migrations in order; returns the ids that ran. */
export async function runMigrations(connection: Connection, log: (msg: string) => void = () => undefined) {
  const db = connection.db as unknown as Db;
  const done = new Set((await db.collection<{ _id: string }>('migrations').find().toArray()).map(m => m._id));
  const ran: string[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    await m.up(db);
    await db.collection<{ _id: string; description: string; appliedAt: Date }>('migrations').insertOne({ _id: m.id, description: m.description, appliedAt: new Date() });
    ran.push(m.id);
    log(`Migration applied: ${m.id}`);
  }
  return ran;
}
