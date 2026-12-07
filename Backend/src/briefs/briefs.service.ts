import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { FilterQuery } from 'mongoose';
import { DbService, exact, like } from '../database/db.service';
import type { Application, ClientBrief, User, WorkItem } from '../database/models';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { serializeBrief, workItemSummary } from '../common/serializers';
import { cleanList, isPast, paginate, today } from '../common/util';
import { BriefQuery, CreateBriefDto, ModerateBriefDto, UpdateBriefDto } from './briefs.dto';

@Injectable()
export class BriefsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private isPrivileged(brief: ClientBrief, user?: User) {
    return !!user && (user.role === 'admin' || brief.ownerId === user.id || brief.reviewerId === user.id);
  }

  private async findOr404(id: string) {
    const brief = await this.db.briefWithPeople(id);
    if (!brief) throw new NotFoundException('Brief not found.');
    return brief;
  }

  private filter(q: BriefQuery): FilterQuery<ClientBrief> {
    const f: FilterQuery<ClientBrief> = {};
    if (q.q) f.$or = [{ title: like(q.q) }, { problem: like(q.q) }, { organization: like(q.q) }];
    if (q.skill) f.skills = like(q.skill);
    if (q.commitment) f.commitment = q.commitment;
    return f;
  }

  /** Public catalogue: published briefs only. */
  async catalogue(q: BriefQuery) {
    const f = { ...this.filter(q), status: 'published', ...(q.availability !== 'all' ? { applyBy: { $gte: today() } } : {}) };
    const { rows, total } = await this.db.page<ClientBrief>(this.db.briefs, f, { publishedAt: -1 }, q.page, q.limit);
    return paginate((await this.db.withBriefPeople(rows)).map(b => serializeBrief(b)), total, q.page, q.limit);
  }

  /** Briefs a staff member is responsible for (owner / assigned reviewer / all for admin). */
  async mine(user: User, q: BriefQuery) {
    const f = this.filter(q);
    if (user.role === 'partner') f.ownerId = user.id;
    else if (user.role === 'reviewer') f.reviewerId = user.id;
    else if (user.role !== 'admin') throw new ForbiddenException();
    if (q.status) f.status = q.status;
    const { rows, total } = await this.db.page<ClientBrief>(this.db.briefs, f, { updatedAt: -1 }, q.page, q.limit);
    const ids = rows.map(r => r.id);
    const counts: { _id: { briefId: string; status: string }; n: number }[] = ids.length
      ? await this.db.applications.aggregate([{ $match: { briefId: { $in: ids } } }, { $group: { _id: { briefId: '$briefId', status: '$status' }, n: { $sum: 1 } } }])
      : [];
    return paginate(
      (await this.db.withBriefPeople(rows)).map(b => ({
        ...serializeBrief(b, { privileged: true }),
        applicationCounts: Object.fromEntries(counts.filter(c => c._id.briefId === b.id).map(c => [c._id.status, c.n])),
      })),
      total, q.page, q.limit,
    );
  }

  async detail(id: string, user?: User) {
    const brief = await this.findOr404(id);
    const privileged = this.isPrivileged(brief, user);
    if (brief.status !== 'published' && brief.status !== 'closed' && !privileged) throw new NotFoundException('Brief not found.');
    const result: Record<string, unknown> = { ...serializeBrief(brief, { privileged }) };
    if (user?.role === 'student') {
      const mine = await this.db.findOne<Application>(this.db.applications, { briefId: id, studentId: user.id });
      result.myApplication = mine ? { id: mine.id, status: mine.status, workItemId: mine.workItemId, createdAt: mine.createdAt, decisionNote: mine.decisionNote } : null;
    }
    if (privileged) {
      const teams = await this.db.withWorkRelations(await this.db.find<WorkItem>(this.db.workItems, { briefId: id }, { sort: { createdAt: 1 } }));
      result.teams = teams.map(workItemSummary);
      result.applicationCount = await this.db.applications.countDocuments({ briefId: id });
    }
    result.permissions = {
      canEdit: !!user && (user.role === 'admin' || (brief.ownerId === user.id && ['draft', 'changes_requested'].includes(brief.status))),
      canSubmit: !!user && brief.ownerId === user.id && ['draft', 'changes_requested'].includes(brief.status),
      canModerate: user?.role === 'admin' && brief.status === 'submitted',
      canClose: !!user && (user.role === 'admin' || brief.ownerId === user.id) && brief.status === 'published',
      canApply: user?.role === 'student' && user.status === 'active' && brief.status === 'published' && !isPast(brief.applyBy) && !result.myApplication,
    };
    return result;
  }

  /** Persist editable fields of a brief. */
  private async save(brief: ClientBrief) {
    const { id, owner: _o, reviewer: _r, createdAt: _c, updatedAt: _u, ...fields } = brief;
    await this.db.briefs.updateOne({ _id: id }, { $set: fields });
  }

  /** Atomic status transition; fails with 409 if another request changed the state first (T05). */
  private async transition(brief: ClientBrief, from: string[], set: Partial<ClientBrief>) {
    const res = await this.db.briefs.updateOne({ _id: brief.id, status: { $in: from } }, { $set: set });
    if (!res.modifiedCount) throw new ConflictException('This brief was changed by someone else. Refresh and try again.');
    Object.assign(brief, set);
  }

  private async validateReviewer(reviewerId?: string | null) {
    if (!reviewerId) return null;
    const reviewer = await this.db.findById<User>(this.db.users, reviewerId);
    if (!reviewer || reviewer.status !== 'active' || !['reviewer', 'admin'].includes(reviewer.role)) {
      throw new BadRequestException({ message: 'Choose an approved reviewer.', fields: { reviewerId: 'Choose an approved reviewer.' } });
    }
    return reviewer;
  }

  private validateDates(dueDate: string, applyBy: string) {
    const fields: Record<string, string> = {};
    if (dueDate < today()) fields.dueDate = 'The delivery date must be in the future.';
    if (applyBy > dueDate) fields.applyBy = 'Applications must close before the delivery date.';
    if (Object.keys(fields).length) throw new BadRequestException({ message: 'Please check the dates.', fields });
  }

  async create(user: User, dto: CreateBriefDto) {
    this.validateDates(dto.dueDate, dto.applyBy);
    await this.validateReviewer(dto.reviewerId);
    const duplicate = await this.db.findOne<ClientBrief>(this.db.briefs, { ownerId: user.id, title: exact(dto.title), status: { $ne: 'closed' } });
    if (duplicate) throw new ConflictException({ message: 'You already have an open brief with this title.', fields: { title: 'You already have an open brief with this title.' } });
    const brief = await this.db.create<ClientBrief>(this.db.briefs, {
      ...dto,
      skills: cleanList(dto.skills),
      acceptanceCriteria: cleanList(dto.acceptanceCriteria),
      reviewerId: dto.reviewerId ?? null,
      ownerId: user.id,
      status: 'draft',
    });
    await this.audit.record(user, 'brief.created', 'brief', brief.id);
    return this.detail(brief.id, user);
  }

  async update(id: string, user: User, dto: UpdateBriefDto) {
    const brief = await this.findOr404(id);
    const isOwner = brief.ownerId === user.id;
    if (user.role !== 'admin' && !(isOwner && ['draft', 'changes_requested'].includes(brief.status))) {
      throw new ForbiddenException('This brief can only be edited while it is a draft or has changes requested.');
    }
    if (dto.reviewerId !== undefined) await this.validateReviewer(dto.reviewerId);
    this.validateDates(dto.dueDate ?? brief.dueDate, dto.applyBy ?? brief.applyBy);
    Object.assign(brief, dto);
    if (dto.skills) brief.skills = cleanList(dto.skills);
    if (dto.acceptanceCriteria) brief.acceptanceCriteria = cleanList(dto.acceptanceCriteria);
    if (brief.status === 'published') brief.version += 1;
    await this.save(brief);
    await this.audit.record(user, 'brief.updated', 'brief', brief.id, { fields: Object.keys(dto) });
    return this.detail(id, user);
  }

  async submit(id: string, user: User) {
    const brief = await this.findOr404(id);
    if (brief.ownerId !== user.id && user.role !== 'admin') throw new ForbiddenException();
    if (!['draft', 'changes_requested'].includes(brief.status)) throw new ConflictException('Only drafts can be submitted for approval.');
    if (!brief.reviewerId) throw new BadRequestException({ message: 'Assign a reviewer before submitting.', fields: { reviewerId: 'Assign a reviewer before submitting.' } });
    this.validateDates(brief.dueDate, brief.applyBy);
    // Conditional update: a concurrent submit/moderation cannot silently overwrite the state.
    await this.transition(brief, ['draft', 'changes_requested'], { status: 'submitted' });
    await this.audit.record(user, 'brief.submitted', 'brief', brief.id);
    await this.notifications.notifyAdmins('Brief awaiting approval', `“${brief.title}” from ${brief.organization} is ready for review.`, `/briefs/${brief.id}`);
    return this.detail(id, user);
  }

  async moderate(id: string, admin: User, dto: ModerateBriefDto) {
    const brief = await this.findOr404(id);
    if (brief.status !== 'submitted') throw new ConflictException('Only submitted briefs can be moderated.');
    if (dto.decision === 'request_changes' && !dto.note) throw new BadRequestException({ message: 'Explain what needs to change.', fields: { note: 'Explain what needs to change.' } });
    brief.status = dto.decision === 'approve' ? 'published' : 'changes_requested';
    brief.moderationNote = dto.note || null;
    if (brief.status === 'published') brief.publishedAt = new Date();
    await this.transition(brief, ['submitted'], { status: brief.status, moderationNote: brief.moderationNote, publishedAt: brief.publishedAt });
    await this.audit.record(admin, `brief.${dto.decision === 'approve' ? 'published' : 'changes_requested'}`, 'brief', brief.id);
    if (brief.status === 'published') {
      await this.notifications.notify([brief.ownerId, brief.reviewerId], 'Brief published', `“${brief.title}” is now live in the catalogue.`, `/briefs/${brief.id}`, { email: true });
    } else {
      await this.notifications.notify([brief.ownerId], 'Changes requested on your brief', dto.note!, `/briefs/${brief.id}`, { email: true });
    }
    return this.detail(id, admin);
  }

  async close(id: string, user: User) {
    const brief = await this.findOr404(id);
    if (brief.ownerId !== user.id && user.role !== 'admin') throw new ForbiddenException();
    if (brief.status !== 'published') throw new ConflictException('Only published briefs can be closed.');
    await this.transition(brief, ['published'], { status: 'closed' });
    await this.db.applications.updateMany({ briefId: id, status: 'pending' }, { $set: { status: 'declined', decisionNote: 'The brief was closed.', decidedAt: new Date(), decidedById: user.id } });
    await this.audit.record(user, 'brief.closed', 'brief', brief.id);
    return this.detail(id, user);
  }

  async remove(id: string, user: User) {
    const brief = await this.findOr404(id);
    if (brief.ownerId !== user.id && user.role !== 'admin') throw new ForbiddenException();
    if (brief.status !== 'draft') throw new ConflictException('Only drafts can be deleted. Close a published brief instead.');
    await this.db.briefs.deleteOne({ _id: id, status: 'draft' });
    await this.audit.record(user, 'brief.deleted', 'brief', id);
  }
}
