import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService, isDuplicateKey } from '../database/db.service';
import type { Application, ClientBrief, User, WorkItem } from '../database/models';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { personRef } from '../common/serializers';
import { isPast } from '../common/util';
import { ApplyDto, DecideApplicationDto } from './applications.dto';
import { createTeam } from '../work-items/teams';

type FullApplication = Application & { student: User; brief: ClientBrief };

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private serialize(a: FullApplication) {
    const brief = a.brief;
    return {
      id: a.id,
      status: a.status,
      motivation: a.motivation,
      sampleUrl: a.sampleUrl,
      consentToShare: a.consentToShare,
      decisionNote: a.decisionNote,
      decidedAt: a.decidedAt,
      workItemId: a.workItemId,
      createdAt: a.createdAt,
      student: { ...personRef(a.student), headline: a.student?.headline ?? null, skills: a.student?.skills ?? null },
      brief: brief ? { id: brief.id, title: brief.title, organization: brief.organization, teamSize: brief.teamSize, reviewer: personRef(brief.reviewer) } : undefined,
    };
  }

  private async full(rows: Application[]) {
    return (await this.db.withStudentsAndBriefs(rows)) as FullApplication[];
  }

  async apply(briefId: string, student: User, dto: ApplyDto) {
    const brief = await this.db.findById<ClientBrief>(this.db.briefs, briefId);
    if (!brief || brief.status !== 'published') throw new NotFoundException('This brief is not open.');
    if (isPast(brief.applyBy)) throw new ConflictException('Applications for this brief have closed.');
    const fields = { motivation: dto.motivation, sampleUrl: dto.sampleUrl ?? null, consentToShare: true, status: 'pending', decisionNote: null, decidedAt: null, decidedById: null, workItemId: null };
    const existing = await this.db.findOne<Application>(this.db.applications, { briefId, studentId: student.id });
    let id: string;
    if (existing) {
      // Only a withdrawn application can be re-opened, and only once (conditional update).
      const res = await this.db.applications.updateOne({ _id: existing.id, status: 'withdrawn' }, { $set: fields });
      if (!res.modifiedCount) throw new ConflictException('You have already applied to this brief.');
      id = existing.id;
    } else {
      try {
        id = (await this.db.create<Application>(this.db.applications, { briefId, studentId: student.id, ...fields })).id;
      } catch (error) {
        // Unique (briefId, studentId) index: a double submit never creates two applications.
        if (isDuplicateKey(error)) throw new ConflictException('You have already applied to this brief.');
        throw error;
      }
    }
    await this.audit.record(student, 'application.submitted', 'application', id, { briefId });
    await this.notifications.notify([brief.reviewerId], 'New application to review', `${student.name} applied to “${brief.title}”.`, '/reviews');
    await this.notifications.notify([brief.ownerId], 'New application received', `A student applied to “${brief.title}”. The assigned reviewer will decide.`, `/briefs/${brief.id}`);
    const [full] = await this.full([(await this.db.findById<Application>(this.db.applications, id))!]);
    return this.serialize(full);
  }

  async mine(student: User) {
    const rows = await this.db.find<Application>(this.db.applications, { studentId: student.id }, { sort: { createdAt: -1 } });
    return (await this.full(rows)).map(a => this.serialize(a));
  }

  /** Reviewer queue (assigned briefs), partner view (own briefs, read-only), admin (all). */
  async queue(user: User, status = 'pending') {
    const scope = user.role === 'reviewer' ? { reviewerId: user.id } : user.role === 'partner' ? { ownerId: user.id } : {};
    const briefIds = user.role === 'admin' ? null : (await this.db.briefs.find(scope, { _id: 1 }).lean()).map(b => b._id as string);
    const filter: Record<string, unknown> = {};
    if (briefIds) filter.briefId = { $in: briefIds };
    if (status !== 'all') filter.status = status;
    const rows = await this.full(await this.db.find<Application>(this.db.applications, filter, { sort: { createdAt: 1 }, limit: 200 }));
    const teams = rows.length ? await this.db.find<WorkItem>(this.db.workItems, { briefId: { $in: [...new Set(rows.map(r => r.briefId))] } }, { sort: { createdAt: 1 } }) : [];
    return rows.map(a => ({
      ...this.serialize(a),
      teams: teams.filter(t => t.briefId === a.briefId).map(t => ({ id: t.id, teamCode: t.teamCode, status: t.status, members: t.memberIds.length })),
    }));
  }

  async withdraw(id: string, student: User) {
    const res = await this.db.applications.updateOne({ _id: id, studentId: student.id, status: 'pending' }, { $set: { status: 'withdrawn' } });
    if (!res.modifiedCount) {
      const app = await this.db.findById<Application>(this.db.applications, id);
      if (!app || app.studentId !== student.id) throw new NotFoundException('Application not found.');
      throw new ConflictException('Only pending applications can be withdrawn.');
    }
    await this.audit.record(student, 'application.withdrawn', 'application', id);
    return { id, status: 'withdrawn' };
  }

  async decide(id: string, user: User, dto: DecideApplicationDto) {
    const app = await this.db.findById<Application>(this.db.applications, id);
    if (!app) throw new NotFoundException('Application not found.');
    const brief = (await this.db.findById<ClientBrief>(this.db.briefs, app.briefId))!;
    if (user.role !== 'admin' && brief.reviewerId !== user.id) throw new ForbiddenException('Only the assigned reviewer can decide this application.');
    if (app.status !== 'pending') throw new ConflictException('This application has already been decided.');
    const student = (await this.db.findById<User>(this.db.users, app.studentId))!;
    const decision = { decisionNote: dto.note || null, decidedAt: new Date(), decidedById: user.id };

    if (dto.decision === 'decline') {
      const res = await this.db.applications.updateOne({ _id: id, status: 'pending' }, { $set: { status: 'declined', ...decision } });
      if (!res.modifiedCount) throw new ConflictException('This application has already been decided.');
      await this.audit.record(user, 'application.declined', 'application', id);
      await this.notifications.notify([app.studentId], 'Application update', `Your application for “${brief.title}” was not selected this time.${dto.note ? ` Note: ${dto.note}` : ''}`, '/briefs', { email: true });
      return { id, status: 'declined' };
    }

    if (brief.status !== 'published') throw new ConflictException('The brief is no longer open.');

    // 1. Claim the application atomically so two reviewers can never place the same student twice (T05).
    const claimed = await this.db.applications.updateOne({ _id: id, status: 'pending' }, { $set: { status: 'accepted', ...decision } });
    if (!claimed.modifiedCount) throw new ConflictException('This application has already been decided.');

    let workItemId: string;
    try {
      workItemId = await this.placeInTeam(brief, app.studentId, dto);
    } catch (error) {
      // Compensate: release the claim so the decision can be retried; nothing is left half-written.
      await this.db.applications.updateOne({ _id: id }, { $set: { status: 'pending', decisionNote: null, decidedAt: null, decidedById: null } });
      throw error;
    }
    await this.db.applications.updateOne({ _id: id }, { $set: { workItemId } });

    await this.audit.record(user, 'application.accepted', 'application', id, { workItemId });
    await this.notifications.notify([app.studentId], 'You’ve been assigned to a project 🎉', `Welcome to the team for “${brief.title}”. Your workspace, milestones and acceptance criteria are ready.`, `/projects/${workItemId}`, { email: true });
    await this.notifications.notify([brief.ownerId], 'A student joined your project', `${student.name} was assigned to “${brief.title}”.`, `/projects/${workItemId}`);
    return { id, status: 'accepted', workItemId };
  }

  /** Add a student to the chosen/first open team (capacity-checked atomically) or create a new team. */
  private async placeInTeam(brief: ClientBrief, studentId: string, dto: DecideApplicationDto) {
    const teams = await this.db.find<WorkItem>(this.db.workItems, { briefId: brief.id }, { sort: { createdAt: 1 } });
    let team: WorkItem | undefined;
    if (dto.workItemId) {
      team = teams.find(t => t.id === dto.workItemId);
      if (!team) throw new BadRequestException('That team does not belong to this brief.');
      if (team.memberIds.length >= brief.teamSize) throw new ConflictException(`Team ${team.teamCode} is full (${brief.teamSize} members).`);
      if (team.status !== 'in_progress' && team.status !== 'changes_requested') throw new ConflictException('That team is no longer accepting members.');
    } else if (!dto.newTeam) {
      team = teams.find(t => t.status === 'in_progress' && t.memberIds.length < brief.teamSize);
    }
    if (!team) return (await createTeam(this.db, brief, [studentId])).id;

    // Capacity guard inside the update: succeeds only while the team still has a free seat.
    const res = await this.db.workItems.updateOne(
      { _id: team.id, status: { $in: ['in_progress', 'changes_requested'] }, [`memberIds.${brief.teamSize - 1}`]: { $exists: false } },
      { $addToSet: { memberIds: studentId } },
    );
    if (!res.matchedCount) throw new ConflictException(`Team ${team.teamCode} just became full or closed. Choose another team.`);
    return team.id;
  }
}
