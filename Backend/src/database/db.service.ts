/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, FilterQuery, Model, SortOrder } from 'mongoose';
import type { Application, CheckIn, ClientBrief, Milestone, Opportunity, PortfolioItem, Review, User, WorkItem } from './models';

type AnyModel = Model<any>;
export type WorkWithRelations = WorkItem & { brief: ClientBrief; members: User[] };
export interface FindOptions { sort?: Record<string, SortOrder>; skip?: number; limit?: number }

/** Convert a lean Mongo document into a plain domain object (`_id` → `id`, embedded milestones too). */
export function plain<T>(doc: any): T {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  const out: any = { id: _id, ...rest };
  if (Array.isArray(rest.milestones)) {
    out.milestones = rest.milestones
      .map((m: any) => { const { _id: mid, ...mr } = m; return { id: mid, workItemId: _id, ...mr }; })
      .sort((a: Milestone, b: Milestone) => a.position - b.position);
  }
  return out as T;
}

/** Escape user input for use inside a case-insensitive regex search. */
const escapeRe = (q: string) => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const like = (q: string) => new RegExp(escapeRe(q), 'i');
/** Case-insensitive exact match. */
export const exact = (q: string) => new RegExp(`^${escapeRe(q)}$`, 'i');

/** True when a Mongo error is a unique-index violation. */
export const isDuplicateKey = (e: unknown) => (e as { code?: number })?.code === 11000;

/**
 * Typed access to every collection plus relation loaders. Services work with plain objects; writes use
 * explicit, conditional updates so state transitions are atomic without multi-document transactions.
 */
@Injectable()
export class DbService {
  constructor(
    @InjectConnection() readonly connection: Connection,
    @InjectModel('User') readonly users: AnyModel,
    @InjectModel('OtpCode') readonly otps: AnyModel,
    @InjectModel('ClientBrief') readonly briefs: AnyModel,
    @InjectModel('Application') readonly applications: AnyModel,
    @InjectModel('WorkItem') readonly workItems: AnyModel,
    @InjectModel('CheckIn') readonly checkIns: AnyModel,
    @InjectModel('Review') readonly reviews: AnyModel,
    @InjectModel('PortfolioItem') readonly portfolio: AnyModel,
    @InjectModel('Opportunity') readonly opportunities: AnyModel,
    @InjectModel('OpportunityInterest') readonly interests: AnyModel,
    @InjectModel('Notification') readonly notifications: AnyModel,
    @InjectModel('AuditLog') readonly auditLogs: AnyModel,
  ) {}

  /* ---------- generic helpers ---------- */

  async find<T>(model: AnyModel, filter: FilterQuery<any> = {}, o: FindOptions = {}): Promise<T[]> {
    let q = model.find(filter);
    if (o.sort) q = q.sort(o.sort);
    if (o.skip) q = q.skip(o.skip);
    if (o.limit) q = q.limit(o.limit);
    return (await q.lean()).map(d => plain<T>(d));
  }

  async findOne<T>(model: AnyModel, filter: FilterQuery<any>, sort?: Record<string, SortOrder>): Promise<T | null> {
    let q = model.findOne(filter);
    if (sort) q = q.sort(sort);
    return plain<T>(await q.lean());
  }

  findById<T>(model: AnyModel, id: string): Promise<T | null> {
    return this.findOne<T>(model, { _id: id });
  }

  async create<T>(model: AnyModel, data: Record<string, any>): Promise<T> {
    const doc = await model.create(data);
    return plain<T>(doc.toObject());
  }

  async insertMany<T>(model: AnyModel, data: Record<string, any>[]): Promise<T[]> {
    if (!data.length) return [];
    const docs = await model.insertMany(data);
    return docs.map(d => plain<T>(d.toObject()));
  }

  /** Paginated find with total count. */
  async page<T>(model: AnyModel, filter: FilterQuery<any>, sort: Record<string, SortOrder>, page: number, limit: number) {
    const [rows, total] = await Promise.all([this.find<T>(model, filter, { sort, skip: (page - 1) * limit, limit }), model.countDocuments(filter)]);
    return { rows, total };
  }

  /* ---------- relation loaders ---------- */

  async usersByIds(ids: (string | null | undefined)[]) {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    const rows = unique.length ? await this.find<User>(this.users, { _id: { $in: unique } }) : [];
    return new Map(rows.map(u => [u.id, u]));
  }

  async withBriefPeople<T extends ClientBrief>(briefs: T[]): Promise<T[]> {
    const people = await this.usersByIds(briefs.flatMap(b => [b.ownerId, b.reviewerId]));
    return briefs.map(b => ({ ...b, owner: people.get(b.ownerId) ?? null, reviewer: b.reviewerId ? people.get(b.reviewerId) ?? null : null }));
  }

  async briefWithPeople(id: string) {
    const b = await this.findById<ClientBrief>(this.briefs, id);
    return b ? (await this.withBriefPeople([b]))[0] : null;
  }

  /** Attach brief (with owner/reviewer) and member users to work items. */
  async withWorkRelations(items: WorkItem[]): Promise<WorkWithRelations[]> {
    if (!items.length) return [];
    const briefs = await this.withBriefPeople(await this.find<ClientBrief>(this.briefs, { _id: { $in: [...new Set(items.map(w => w.briefId))] } }));
    const briefMap = new Map(briefs.map(b => [b.id, b]));
    const members = await this.usersByIds(items.flatMap(w => w.memberIds));
    return items.map(w => ({ ...w, brief: briefMap.get(w.briefId)!, members: w.memberIds.map(id => members.get(id)).filter((u): u is User => !!u) }));
  }

  async workWithRelations(id: string) {
    const w = await this.findById<WorkItem>(this.workItems, id);
    return w ? (await this.withWorkRelations([w]))[0] : null;
  }

  async withAuthors(rows: CheckIn[]) {
    const people = await this.usersByIds(rows.map(r => r.authorId));
    return rows.map(r => ({ ...r, author: people.get(r.authorId) ?? null }));
  }

  async withReviewers(rows: Review[]) {
    const people = await this.usersByIds(rows.map(r => r.reviewerId));
    return rows.map(r => ({ ...r, reviewer: people.get(r.reviewerId) ?? null }));
  }

  async withStudentsAndBriefs(rows: Application[]) {
    const [people, briefs] = await Promise.all([
      this.usersByIds(rows.map(r => r.studentId)),
      this.find<ClientBrief>(this.briefs, { _id: { $in: [...new Set(rows.map(r => r.briefId))] } }).then(b => this.withBriefPeople(b)),
    ]);
    const briefMap = new Map(briefs.map(b => [b.id, b]));
    return rows.map(r => ({ ...r, student: people.get(r.studentId)!, brief: briefMap.get(r.briefId)! }));
  }

  async withPortfolioRelations(rows: PortfolioItem[]) {
    const [owners, works] = await Promise.all([
      this.usersByIds(rows.map(r => r.ownerId)),
      this.find<WorkItem>(this.workItems, { _id: { $in: [...new Set(rows.map(r => r.workItemId))] } }).then(w => this.withWorkRelations(w)),
    ]);
    const workMap = new Map(works.map(w => [w.id, w]));
    return rows.map(r => ({ ...r, owner: owners.get(r.ownerId)!, workItem: workMap.get(r.workItemId)! }));
  }

  async withVerifiers(rows: Opportunity[]) {
    const people = await this.usersByIds(rows.map(r => r.verifiedById));
    return rows.map(r => ({ ...r, verifiedBy: r.verifiedById ? people.get(r.verifiedById) ?? null : null }));
  }
}
