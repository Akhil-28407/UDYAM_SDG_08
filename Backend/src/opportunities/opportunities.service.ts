import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService, isDuplicateKey, like } from '../database/db.service';
import type { Opportunity, OpportunityInterest, User } from '../database/models';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { personRef } from '../common/serializers';
import { cleanList, isPast, paginate, today } from '../common/util';
import { CreateOpportunityDto, InterestDto, OpportunityQuery, UpdateOpportunityDto, VerifyOpportunityDto } from './opportunities.dto';

/** Aggregates smaller than this are suppressed to protect individuals. */
export const MIN_GROUP = 5;
export const suppress = (n: number) => (n === 0 ? 0 : n < MIN_GROUP ? `<${MIN_GROUP}` : n);

@Injectable()
export class OpportunitiesService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private serialize(o: Opportunity) {
    return {
      id: o.id, title: o.title, organization: o.organization, type: o.type, details: o.details, officialUrl: o.officialUrl,
      location: o.location, skills: o.skills ?? [], closesOn: o.closesOn, reviewDue: o.reviewDue, status: o.status,
      verifiedAt: o.verifiedAt, verifiedBy: personRef(o.verifiedBy), verificationNote: o.verificationNote,
      stale: o.status === 'published' && isPast(o.reviewDue),
      closed: isPast(o.closesOn),
      createdAt: o.createdAt, updatedAt: o.updatedAt,
    };
  }

  async list(q: OpportunityQuery, user?: User) {
    const filter: Record<string, unknown> = { status: 'published' };
    if (q.type) filter.type = q.type;
    if (q.q) filter.$or = [{ title: like(q.q) }, { organization: like(q.q) }, { details: like(q.q) }];
    const page = await this.db.page<Opportunity>(this.db.opportunities, filter, { verifiedAt: -1 }, q.page, q.limit);
    const rows = await this.db.withVerifiers(page.rows);
    const total = page.total;
    const mine = user && rows.length ? await this.db.find<OpportunityInterest>(this.db.interests, { userId: user.id, opportunityId: { $in: rows.map(r => r.id) } }) : [];
    return paginate(rows.map(o => ({ ...this.serialize(o), myInterest: mine.find(m => m.opportunityId === o.id)?.status ?? null })), total, q.page, q.limit);
  }

  async manage(user: User, q: OpportunityQuery) {
    const filter: Record<string, unknown> = {};
    if (user.role === 'partner') filter.createdById = user.id;
    if (q.status && q.status !== 'all') filter.status = q.status;
    const rows = await this.db.withVerifiers(await this.db.find<Opportunity>(this.db.opportunities, filter, { sort: { updatedAt: -1 }, limit: 200 }));
    const counts: { _id: { id: string; status: string }; n: number }[] = rows.length
      ? await this.db.interests.aggregate([{ $match: { opportunityId: { $in: rows.map(r => r.id) }, consentToTrack: true } }, { $group: { _id: { id: '$opportunityId', status: '$status' }, n: { $sum: 1 } } }])
      : [];
    const count = (id: string, status: string) => counts.find(c => c._id.id === id && c._id.status === status)?.n ?? 0;
    return rows.map(o => ({
      ...this.serialize(o),
      canVerify: user.role === 'admin' || user.role === 'reviewer',
      // Small-group suppression: counts under 5 are shown as "<5".
      engagement: { saved: suppress(count(o.id, 'saved')), applied: suppress(count(o.id, 'applied')) },
    }));
  }

  async create(user: User, dto: CreateOpportunityDto) {
    const o = await this.db.create<Opportunity>(this.db.opportunities, { ...dto, skills: cleanList(dto.skills), closesOn: dto.closesOn ?? null, location: dto.location ?? null, createdById: user.id, status: 'draft', reviewDue: today() });
    await this.audit.record(user, 'opportunity.created', 'opportunity', o.id);
    if (user.role === 'partner') await this.notifications.notifyAdmins('Opportunity to verify', `“${o.title}” (${o.organization}) needs source verification.`, '/opportunities?tab=manage');
    return this.serialize(o);
  }

  private async editable(id: string, user: User) {
    const o = await this.db.findById<Opportunity>(this.db.opportunities, id);
    if (!o) throw new NotFoundException('Opportunity not found.');
    if (user.role === 'partner' && o.createdById !== user.id) throw new ForbiddenException();
    return o;
  }

  private async save(o: Opportunity) {
    const { id, verifiedBy: _v, createdAt: _c, updatedAt: _u, ...fields } = o;
    await this.db.opportunities.updateOne({ _id: id }, { $set: fields });
    return (await this.db.withVerifiers([(await this.db.findById<Opportunity>(this.db.opportunities, id))!]))[0];
  }

  async update(id: string, user: User, dto: UpdateOpportunityDto) {
    const o = await this.editable(id, user);
    Object.assign(o, dto);
    if (dto.skills) o.skills = cleanList(dto.skills);
    // Any content change by a non-verifier sends the listing back to draft for re-verification.
    if (user.role === 'partner' && o.status === 'published') { o.status = 'draft'; o.verifiedAt = null; o.verifiedById = null; }
    const saved = await this.save(o);
    await this.audit.record(user, 'opportunity.updated', 'opportunity', id);
    return this.serialize(saved);
  }

  async verify(id: string, user: User, dto: VerifyOpportunityDto) {
    const o = await this.editable(id, user);
    if (dto.reviewDue <= today()) throw new BadRequestException({ message: 'The re-verification date must be in the future.', fields: { reviewDue: 'Choose a future date.' } });
    if (o.createdById === user.id && user.role !== 'admin') throw new ForbiddenException('Someone other than the author must verify this listing.');
    Object.assign(o, { status: 'published', verifiedById: user.id, verifiedAt: new Date(), reviewDue: dto.reviewDue, verificationNote: dto.note });
    const saved = await this.save(o);
    await this.audit.record(user, 'opportunity.verified', 'opportunity', id);
    await this.notifications.notify([o.createdById], 'Opportunity verified & published', `“${o.title}” is now listed.`, '/opportunities', { exclude: user.id });
    return this.serialize(saved);
  }

  async archive(id: string, user: User) {
    const o = await this.editable(id, user);
    o.status = 'archived';
    const saved = await this.save(o);
    await this.audit.record(user, 'opportunity.archived', 'opportunity', id);
    return this.serialize(saved);
  }

  async setInterest(id: string, user: User, dto: InterestDto) {
    const o = await this.db.findOne<Opportunity>(this.db.opportunities, { _id: id, status: 'published' });
    if (!o) throw new NotFoundException('Opportunity not found.');
    if (dto.status === 'applied' && !dto.consentToTrack) throw new BadRequestException({ message: 'Consent is required to record that you applied.', fields: { consentToTrack: 'Consent is required to record that you applied.' } });
    const existing = await this.db.findOne<OpportunityInterest>(this.db.interests, { opportunityId: id, userId: user.id });
    if (existing?.status === 'applied' && dto.status === 'saved') throw new ConflictException('You already marked this as applied.');
    try {
      await this.db.interests.updateOne({ opportunityId: id, userId: user.id }, { $set: { ...dto }, $setOnInsert: { opportunityId: id, userId: user.id } }, { upsert: true });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error; // concurrent upsert: the other request already created it
      await this.db.interests.updateOne({ opportunityId: id, userId: user.id }, { $set: { ...dto } });
    }
    await this.audit.record(user, `opportunity.${dto.status}`, 'opportunity', id);
    return { id, myInterest: dto.status };
  }

  async removeInterest(id: string, user: User) {
    await this.db.interests.deleteOne({ opportunityId: id, userId: user.id });
    return { id, myInterest: null };
  }

  async myInterests(user: User) {
    const rows = await this.db.find<OpportunityInterest>(this.db.interests, { userId: user.id }, { sort: { updatedAt: -1 } });
    const opps = await this.db.withVerifiers(await this.db.find<Opportunity>(this.db.opportunities, { _id: { $in: rows.map(r => r.opportunityId) } }));
    const byId = new Map(opps.map(o => [o.id, o]));
    return rows.filter(r => byId.has(r.opportunityId)).map(r => ({ status: r.status, updatedAt: r.updatedAt, opportunity: this.serialize(byId.get(r.opportunityId)!) }));
  }
}
