import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService, exact } from '../database/db.service';
import type { CheckIn, ClientBrief, Review, User, WorkItem } from '../database/models';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { personRef, workItemSummary } from '../common/serializers';
import { AddMilestoneDto, CheckInDto, CreateWorkItemDto, ReviewDto, UpdateMilestoneDto, UpdateWorkItemDto } from './work-items.dto';
import { createTeam } from './teams';

const EDITABLE = ['in_progress', 'changes_requested'];
type Loaded = WorkItem & { brief: ClientBrief; members: User[] };

@Injectable()
export class WorkItemsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private roleIn(w: Loaded, user: User) {
    return {
      member: w.memberIds.includes(user.id),
      reviewer: w.brief.reviewerId === user.id,
      owner: w.brief.ownerId === user.id,
      admin: user.role === 'admin',
    };
  }

  /** Load a work item the user is allowed to see (members, assigned reviewer, client owner, admin); others get 404. */
  private async load(id: string, user: User) {
    const w = (await this.db.workWithRelations(id)) as Loaded | null;
    if (!w) throw new NotFoundException('Project not found.');
    const r = this.roleIn(w, user);
    if (!r.member && !r.reviewer && !r.owner && !r.admin) throw new NotFoundException('Project not found.');
    return { w, r };
  }

  private requireEditableMember(w: WorkItem, r: ReturnType<WorkItemsService['roleIn']>) {
    if (!r.member) throw new ForbiddenException('Only team members can change this project.');
    if (!EDITABLE.includes(w.status)) throw new ConflictException(w.status === 'in_review' ? 'The project is under review. Wait for the reviewer’s decision.' : 'This project has been accepted and is now read-only.');
  }

  /** Conditional update that only applies while the project is still editable; otherwise 409. */
  private async updateEditable(id: string, update: Record<string, unknown>, extraFilter: Record<string, unknown> = {}) {
    const res = await this.db.workItems.updateOne({ _id: id, status: { $in: EDITABLE }, ...extraFilter }, update);
    if (!res.matchedCount) throw new ConflictException('This project changed while you were editing. Refresh and try again.');
  }

  private note(workItemId: string, authorId: string, body: string, milestoneId: string | null = null) {
    return this.db.checkIns.create({ workItemId, authorId, kind: 'system', body, milestoneId });
  }

  async list(user: User, status = 'active') {
    const filter: Record<string, unknown> = {};
    if (user.role === 'student') filter.memberIds = user.id;
    else if (user.role === 'reviewer' || user.role === 'partner') {
      const scope = user.role === 'reviewer' ? { reviewerId: user.id } : { ownerId: user.id };
      filter.briefId = { $in: (await this.db.briefs.find(scope, { _id: 1 }).lean()).map(b => b._id) };
    }
    if (status === 'active') filter.status = { $ne: 'accepted' };
    else if (status !== 'all') filter.status = status;
    const rows = await this.db.withWorkRelations(await this.db.find<WorkItem>(this.db.workItems, filter, { sort: { updatedAt: -1 } }));
    return rows.map(w => workItemSummary(w as Loaded));
  }

  /** POST /work-items — create a team workspace from a published brief (assigned reviewer or admin). */
  async create(user: User, dto: CreateWorkItemDto) {
    const brief = await this.db.findById<ClientBrief>(this.db.briefs, dto.briefId);
    if (!brief) throw new NotFoundException('Brief not found.');
    if (user.role !== 'admin' && brief.reviewerId !== user.id) throw new ForbiddenException('Only the assigned reviewer can create teams for this brief.');
    if (brief.status !== 'published') throw new ConflictException('Teams can only be created for a published brief.');
    // Duplicate guard: never leave two empty workspaces for the same brief.
    if (await this.db.workItems.exists({ briefId: brief.id, memberIds: { $size: 0 } })) throw new ConflictException('An empty team already exists for this brief. Assign students to it first.');
    const w = await createTeam(this.db, brief);
    await this.audit.record(user, 'work.created', 'work_item', w.id, { briefId: brief.id });
    const [full] = await this.db.withWorkRelations([w]);
    return { id: w.id, status: w.status, data: workItemSummary(full as Loaded) };
  }

  async detail(id: string, user: User) {
    const { w, r } = await this.load(id, user);
    const [checkIns, reviews] = await Promise.all([
      this.db.find<CheckIn>(this.db.checkIns, { workItemId: id }, { sort: { createdAt: -1 }, limit: 100 }).then(rows => this.db.withAuthors(rows)),
      this.db.find<Review>(this.db.reviews, { workItemId: id }, { sort: { reviewedAt: -1 } }).then(rows => this.db.withReviewers(rows)),
    ]);
    const allMilestones = w.milestones.every(m => m.state === 'completed');
    const allCriteria = w.criteria.every(c => c.met);
    return {
      ...workItemSummary(w),
      brief: {
        id: w.brief.id, title: w.brief.title, organization: w.brief.organization, problem: w.brief.problem, scope: w.brief.scope,
        deliverable: w.brief.deliverable, dueDate: w.brief.dueDate, skills: w.brief.skills, version: w.brief.version,
        confidentiality: w.brief.confidentiality, owner: personRef(w.brief.owner), reviewer: personRef(w.brief.reviewer),
      },
      scopeVersion: w.scopeVersion,
      scopeChanged: w.brief.version !== w.scopeVersion,
      criteriaList: w.criteria,
      milestoneList: w.milestones.map(m => ({ id: m.id, title: m.title, dueDate: m.dueDate, state: m.state, evidenceUrl: m.evidenceUrl, completedAt: m.completedAt, position: m.position })),
      handoverNote: w.handoverNote,
      checkIns: checkIns.map(c => ({ id: c.id, kind: c.kind, body: c.body, milestoneId: c.milestoneId, createdAt: c.createdAt, author: personRef(c.author) })),
      reviews: reviews.map(rv => ({ id: rv.id, decision: rv.decision, feedback: rv.feedback, rating: rv.rating, criteriaAssessment: rv.criteriaAssessment, reviewedAt: rv.reviewedAt, reviewer: personRef(rv.reviewer), reviewerRole: rv.reviewerRole })),
      readiness: { milestones: allMilestones, criteria: allCriteria, deliverable: !!w.deliverableUrl },
      viewer: r,
      permissions: {
        canEdit: r.member && EDITABLE.includes(w.status),
        canSubmit: r.member && EDITABLE.includes(w.status) && allMilestones && allCriteria && !!w.deliverableUrl,
        canReview: (r.reviewer || r.admin) && w.status === 'in_review',
        canComment: true,
      },
    };
  }

  async update(id: string, user: User, dto: UpdateWorkItemDto) {
    const { w, r } = await this.load(id, user);
    this.requireEditableMember(w, r);
    const set: Record<string, unknown> = {};
    if (dto.deliverableUrl !== undefined) set.deliverableUrl = dto.deliverableUrl;
    if (dto.handoverNote !== undefined) set.handoverNote = dto.handoverNote || null;
    if (Object.keys(set).length) await this.updateEditable(id, { $set: set });
    await this.audit.record(user, 'work.updated', 'work_item', id, { fields: Object.keys(dto) });
    return this.detail(id, user);
  }

  async setCriterion(id: string, criterionId: string, user: User, met: boolean) {
    const { w, r } = await this.load(id, user);
    this.requireEditableMember(w, r);
    if (!w.criteria.some(c => c.id === criterionId)) throw new NotFoundException('Criterion not found.');
    const res = await this.db.workItems.updateOne({ _id: id, status: { $in: EDITABLE } }, { $set: { 'criteria.$[c].met': met } }, { arrayFilters: [{ 'c.id': criterionId }] });
    if (!res.matchedCount) throw new ConflictException('This project changed while you were editing. Refresh and try again.');
    await this.audit.record(user, 'work.criterion_set', 'work_item', id, { criterionId, met });
    return this.detail(id, user);
  }

  async addMilestone(id: string, user: User, dto: AddMilestoneDto) {
    const { w, r } = await this.load(id, user);
    if (!r.member && !r.reviewer && !r.admin) throw new ForbiddenException('Only the team or reviewer can add milestones.');
    if (!EDITABLE.includes(w.status)) throw new ConflictException('Milestones cannot be added after submission.');
    const dup = { message: 'A milestone with this name already exists.', fields: { title: 'A milestone with this name already exists.' } };
    if (w.milestones.some(m => m.title.toLowerCase() === dto.title.toLowerCase())) throw new ConflictException(dup);
    const milestone = { _id: randomUUID(), title: dto.title, dueDate: dto.dueDate, position: w.milestones.length, state: 'pending', evidenceUrl: null, completedAt: null, updatedAt: new Date() };
    // The title condition makes the push itself duplicate-safe under concurrent requests.
    const res = await this.db.workItems.updateOne({ _id: id, status: { $in: EDITABLE }, 'milestones.title': { $not: exact(dto.title) } }, { $push: { milestones: milestone } });
    if (!res.modifiedCount) throw new ConflictException(dup);
    await this.audit.record(user, 'milestone.added', 'work_item', id, { milestoneId: milestone._id });
    return this.detail(id, user);
  }

  async updateMilestone(id: string, milestoneId: string, user: User, dto: UpdateMilestoneDto) {
    const { w, r } = await this.load(id, user);
    this.requireEditableMember(w, r);
    const m = w.milestones.find(x => x.id === milestoneId);
    if (!m) throw new NotFoundException('Milestone not found.');
    const set: Record<string, unknown> = { 'milestones.$.updatedAt': new Date() };
    const evidenceUrl = dto.evidenceUrl !== undefined ? dto.evidenceUrl : m.evidenceUrl;
    if (dto.evidenceUrl !== undefined) set['milestones.$.evidenceUrl'] = dto.evidenceUrl;
    if (dto.title) set['milestones.$.title'] = dto.title;
    if (dto.dueDate) set['milestones.$.dueDate'] = dto.dueDate;
    const stateChanged = !!dto.state && dto.state !== m.state;
    // A completed milestone must always carry evidence: blocks completing without a link and removing it later.
    if ((dto.state ?? m.state) === 'completed' && !evidenceUrl) {
      throw new BadRequestException({ message: 'Add an evidence link before completing this milestone.', fields: { evidenceUrl: 'Add an evidence link (repo, doc, design, demo) before marking complete.' } });
    }
    if (stateChanged) {
      set['milestones.$.state'] = dto.state;
      set['milestones.$.completedAt'] = dto.state === 'completed' ? new Date() : null;
    }
    await this.updateEditable(id, { $set: set }, { 'milestones._id': milestoneId });
    if (stateChanged) await this.note(id, user.id, `Milestone “${dto.title ?? m.title}” moved to ${dto.state!.replace('_', ' ')}.`, m.id);
    await this.audit.record(user, 'milestone.updated', 'milestone', m.id, { state: dto.state ?? m.state, evidence: dto.evidenceUrl !== undefined });
    return this.detail(id, user);
  }

  async addCheckIn(id: string, user: User, dto: CheckInDto) {
    const { w } = await this.load(id, user);
    if (dto.milestoneId && !w.milestones.some(m => m.id === dto.milestoneId)) throw new BadRequestException('That milestone is not part of this project.');
    await this.db.checkIns.create({ workItemId: id, authorId: user.id, body: dto.body, kind: dto.kind ?? 'update', milestoneId: dto.milestoneId ?? null });
    const recipients = [...w.memberIds, w.brief.reviewerId, ...(dto.kind === 'blocker' ? [w.brief.ownerId] : [])];
    await this.notifications.notify(recipients, dto.kind === 'blocker' ? `Blocker raised on ${w.teamCode}` : `New check-in on ${w.teamCode}`, `${user.name}: ${dto.body.slice(0, 140)}`, `/projects/${id}`, { exclude: user.id, email: dto.kind === 'blocker' });
    return this.detail(id, user);
  }

  async submit(id: string, user: User) {
    const { w, r } = await this.load(id, user);
    this.requireEditableMember(w, r);
    const missing: Record<string, string> = {};
    if (!w.milestones.every(m => m.state === 'completed')) missing.milestones = 'Complete every milestone with evidence.';
    if (!w.criteria.every(c => c.met)) missing.criteria = 'Self-check every acceptance criterion.';
    if (!w.deliverableUrl) missing.deliverableUrl = 'Add the final deliverable link.';
    if (Object.keys(missing).length) throw new BadRequestException({ message: 'The project is not ready for review yet.', fields: missing });
    await this.updateEditable(id, { $set: { status: 'in_review', submittedAt: new Date() } });
    await this.note(id, user.id, 'Deliverable submitted for review.');
    await this.audit.record(user, 'work.submitted', 'work_item', id);
    await this.notifications.notify([w.brief.reviewerId], 'Deliverable ready for review', `Team ${w.teamCode} submitted “${w.brief.title}”.`, `/projects/${id}`, { email: true });
    await this.notifications.notify([w.brief.ownerId], 'Deliverable submitted', `Team ${w.teamCode} submitted “${w.brief.title}” for review.`, `/projects/${id}`);
    return this.detail(id, user);
  }

  async review(id: string, user: User, dto: ReviewDto) {
    const { w, r } = await this.load(id, user);
    if (!r.reviewer && !r.admin) throw new ForbiddenException('Only the assigned reviewer can record a review.');
    if (w.memberIds.includes(user.id)) throw new ForbiddenException('You cannot review your own work.');
    if (w.status !== 'in_review') throw new ConflictException('This project is not awaiting review.');
    const assessment = w.criteria.map(c => ({ ...c, met: dto.criteria.find(x => x.id === c.id)?.met ?? false }));
    if (dto.decision === 'accepted' && !assessment.every(c => c.met)) {
      throw new BadRequestException({ message: 'Every acceptance criterion must be met to accept. Request changes instead.', fields: { criteria: 'Every criterion must be met to accept.' } });
    }
    const accepted = dto.decision === 'accepted';
    // Atomic transition out of in_review: a double-submitted review cannot record two decisions.
    const res = await this.db.workItems.updateOne(
      { _id: id, status: 'in_review' },
      { $set: { status: accepted ? 'accepted' : 'changes_requested', criteria: assessment, ...(accepted ? { acceptedAt: new Date() } : {}) } },
    );
    if (!res.modifiedCount) throw new ConflictException('This project is not awaiting review.');
    const review = await this.db.create<Review>(this.db.reviews, { workItemId: id, reviewerId: user.id, reviewerRole: user.role, decision: dto.decision, feedback: dto.feedback, criteriaAssessment: assessment, rating: dto.rating ?? null });
    await this.note(id, user.id, accepted ? 'Reviewer accepted the deliverable. 🎉' : 'Reviewer requested changes.');
    await this.audit.record(user, `review.${dto.decision}`, 'work_item', id, { reviewId: review.id });
    await this.notifications.notify(w.memberIds, accepted ? 'Your deliverable was accepted 🎉' : 'Changes requested', accepted ? `“${w.brief.title}” was accepted. You can now add it to your portfolio.` : `The reviewer left feedback on “${w.brief.title}”.`, accepted ? '/portfolio' : `/projects/${id}`, { email: true });
    await this.notifications.notify([w.brief.ownerId], accepted ? 'Deliverable accepted' : 'Reviewer requested changes', `Team ${w.teamCode} · “${w.brief.title}”.`, `/projects/${id}`);
    return this.detail(id, user);
  }
}
