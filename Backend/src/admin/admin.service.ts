import { Injectable } from '@nestjs/common';
import { DbService } from '../database/db.service';
import type { Application, AuditLog, CheckIn, ClientBrief, Opportunity, PortfolioItem, Review, User, WorkItem } from '../database/models';
import { suppress } from '../opportunities/opportunities.service';
import { isPast, paginate } from '../common/util';
import { workItemSummary } from '../common/serializers';

const countBy = <T>(rows: T[], key: (r: T) => string) => rows.reduce<Record<string, number>>((acc, r) => ((acc[key(r)] = (acc[key(r)] ?? 0) + 1), acc), {});

export function csv(rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
    // Neutralise spreadsheet formula injection and quote.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return [headers.join(','), ...rows.map(r => headers.map(h => cell(r[h])).join(','))].join('\n');
}

@Injectable()
export class AdminService {
  constructor(private readonly db: DbService) {}

  private all<T>(model: DbService['users'], filter: Record<string, unknown> = {}, sort?: Record<string, 1 | -1>) {
    return this.db.find<T>(model, filter, sort ? { sort } : {});
  }

  /**
   * Chart data for the dashboard, scoped to the work items the user can already see:
   * a 7-day delivery activity series, a status breakdown, upcoming milestones and recent check-ins.
   */
  private async insights(work: WorkItem[]) {
    const ids = work.map(w => w.id);
    const [checkIns, reviews] = ids.length
      ? await Promise.all([
          this.db.find<CheckIn>(this.db.checkIns, { workItemId: { $in: ids } }, { sort: { createdAt: -1 } }).then(rows => this.db.withAuthors(rows)),
          this.db.find<Review>(this.db.reviews, { workItemId: { $in: ids } }),
        ])
      : [[], []];
    const code = new Map(work.map(w => [w.id, w.teamCode]));
    const dayKey = (d: Date) => d.toISOString().slice(0, 10);
    const days = Array.from({ length: 14 }, (_, i) => dayKey(new Date(Date.now() - (13 - i) * 86_400_000)));
    const series = days.map(date => {
      const on = (d?: Date | null) => !!d && dayKey(new Date(d)) === date;
      const checkInCount = checkIns.filter(c => c.kind !== 'system' && on(c.createdAt)).length;
      const milestones = work.flatMap(w => w.milestones ?? []).filter(m => on(m.completedAt)).length;
      const reviewCount = reviews.filter(r => on(r.reviewedAt)).length;
      return { date, checkIns: checkInCount, milestones, reviews: reviewCount, total: checkInCount + milestones + reviewCount };
    });
    const activity = series.slice(7);
    const sum = (rows: typeof series) => rows.reduce((n, d) => n + d.total, 0);
    const upcoming = work
      .filter(w => w.status !== 'accepted')
      .flatMap(w => (w.milestones ?? []).filter(m => m.state !== 'completed').map(m => ({ id: m.id, title: m.title, dueDate: m.dueDate, state: m.state, workItemId: w.id, teamCode: w.teamCode })))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5);
    const recent = checkIns.filter(c => c.kind !== 'system').slice(0, 5).map(c => ({
      id: c.id, kind: c.kind, body: c.body, createdAt: c.createdAt, workItemId: c.workItemId, teamCode: code.get(c.workItemId) ?? '', author: c.author ? { id: c.author.id, name: c.author.name } : null,
    }));
    return {
      activity,
      activityWeekTotal: sum(activity),
      activityPrevWeekTotal: sum(series.slice(0, 7)),
      breakdown: Object.fromEntries(['in_progress', 'in_review', 'changes_requested', 'accepted'].map(s => [s, work.filter(w => w.status === s).length])),
      upcoming,
      recent,
    };
  }

  /** Aggregate outcome indicators from the blueprint (section I / D). No personal records. */
  async stats() {
    const [users, briefs, apps, work, reviews, portfolio, opps, applied] = await Promise.all([
      this.all<User>(this.db.users),
      this.all<ClientBrief>(this.db.briefs),
      this.all<Application>(this.db.applications),
      this.all<WorkItem>(this.db.workItems),
      this.all<Review>(this.db.reviews),
      this.all<PortfolioItem>(this.db.portfolio),
      this.all<Opportunity>(this.db.opportunities),
      this.db.interests.countDocuments({ status: 'applied', consentToTrack: true }),
    ]);
    const accepted = work.filter(w => w.status === 'accepted');
    const ratings = reviews.map(r => r.rating).filter((n): n is number => typeof n === 'number');
    const firstPass = accepted.filter(w => reviews.filter(r => r.workItemId === w.id).length === 1).length;
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const end = new Date(Date.now() - (7 - i) * 7 * 86_400_000);
      const start = new Date(end.getTime() - 7 * 86_400_000);
      const inRange = (d?: Date | null) => !!d && d > start && d <= end;
      return { week: end.toISOString().slice(0, 10), started: work.filter(w => inRange(w.createdAt)).length, accepted: accepted.filter(w => inRange(w.acceptedAt)).length, reviews: reviews.filter(r => inRange(r.reviewedAt)).length };
    });
    const totalCriteria = work.reduce((n, w) => n + w.criteria.length, 0);
    const metCriteria = work.reduce((n, w) => n + w.criteria.filter(c => c.met).length, 0);
    return {
      generatedAt: new Date(),
      users: { byRole: countBy(users, u => u.role), byStatus: countBy(users, u => u.status), total: users.length },
      briefs: { byStatus: countBy(briefs, b => b.status), stale: briefs.filter(b => b.status === 'published' && isPast(b.dueDate)).length, total: briefs.length },
      applications: { byStatus: countBy(apps, a => a.status), total: apps.length },
      work: { byStatus: countBy(work, w => w.status), total: work.length },
      outcomes: {
        deliverablesAccepted: accepted.length,
        acceptanceRate: work.length ? Math.round((accepted.length / work.length) * 100) : 0,
        criteriaCompletion: totalCriteria ? Math.round((metCriteria / totalCriteria) * 100) : 0,
        reviewedArtefacts: portfolio.length,
        publicArtefacts: portfolio.filter(p => p.publicStatus === 'public').length,
        reviewsRecorded: reviews.length,
        averageRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
        averageFeedbackLength: reviews.length ? Math.round(reviews.reduce((n, r) => n + r.feedback.length, 0) / reviews.length) : 0,
        verifiedApplications: suppress(applied),
        firstPassAccepted: firstPass,
      },
      opportunities: { published: opps.filter(o => o.status === 'published').length, stale: opps.filter(o => o.status === 'published' && isPast(o.reviewDue)).length, drafts: opps.filter(o => o.status === 'draft').length },
      trend: weeks,
      method: 'Counts are computed live from platform records. Groups smaller than 5 are suppressed. Indicators describe platform activity, not employment outcomes.',
    };
  }

  async auditLog(page: number, limit: number, entity?: string) {
    const { rows, total } = await this.db.page<AuditLog>(this.db.auditLogs, entity ? { entity } : {}, { createdAt: -1 }, page, limit);
    const actors = await this.db.usersByIds(rows.map(r => r.actorId));
    return paginate(rows.map(r => ({ ...r, actor: (r.actorId && actors.get(r.actorId)?.name) || (r.actorId ? 'Deleted user' : 'System') })), total, page, limit);
  }

  /** Pseudonymous CSV exports: team codes and client codes, no emails. */
  async export(dataset: string) {
    if (dataset === 'briefs') {
      const rows = await this.all<ClientBrief>(this.db.briefs, {}, { createdAt: -1 });
      return csv(rows.map(b => ({ id: b.id, client_code: b.clientCode, title: b.title, status: b.status, commitment: b.commitment, effort_hours: b.effortHours, team_size: b.teamSize, due_date: b.dueDate, published_at: b.publishedAt, created_at: b.createdAt })));
    }
    if (dataset === 'work-items') {
      const rows = await this.db.withWorkRelations(await this.all<WorkItem>(this.db.workItems, {}, { createdAt: -1 }));
      return csv(rows.map(w => { const s = workItemSummary(w); return { id: w.id, team_code: w.teamCode, brief: w.brief.title, status: w.status, team_size: w.members.length, criteria_met: s.criteria.met, criteria_total: s.criteria.total, milestones_done: s.milestones.completed, milestones_total: s.milestones.total, submitted_at: w.submittedAt, accepted_at: w.acceptedAt }; }));
    }
    if (dataset === 'reviews') {
      const rows = await this.all<Review>(this.db.reviews, {}, { reviewedAt: -1 });
      const teams = new Map((await this.all<WorkItem>(this.db.workItems)).map(w => [w.id, w.teamCode]));
      return csv(rows.map(r => ({ id: r.id, team_code: teams.get(r.workItemId) ?? '', decision: r.decision, rating: r.rating, criteria_met: r.criteriaAssessment.filter(c => c.met).length, criteria_total: r.criteriaAssessment.length, feedback_chars: r.feedback.length, reviewed_at: r.reviewedAt })));
    }
    if (dataset === 'opportunities') {
      const rows = await this.all<Opportunity>(this.db.opportunities, {}, { updatedAt: -1 });
      return csv(rows.map(o => ({ id: o.id, title: o.title, organization: o.organization, type: o.type, status: o.status, official_url: o.officialUrl, verified_at: o.verifiedAt, review_due: o.reviewDue, stale: o.status === 'published' && isPast(o.reviewDue) })));
    }
    return null;
  }

  /** Role-aware dashboard counters for any signed-in user. */
  async dashboard(user: User) {
    if (user.role === 'student') {
      const [apps, work, portfolio] = await Promise.all([
        this.all<Application>(this.db.applications, { studentId: user.id }),
        this.all<WorkItem>(this.db.workItems, { memberIds: user.id }).then(rows => this.db.withWorkRelations(rows)),
        this.all<PortfolioItem>(this.db.portfolio, { ownerId: user.id }),
      ]);
      const openBriefs = await this.db.briefs.countDocuments({ status: 'published', applyBy: { $gte: new Date().toISOString().slice(0, 10) } });
      return {
        role: 'student',
        counts: { openBriefs, pendingApplications: apps.filter(a => a.status === 'pending').length, activeProjects: work.filter(w => w.status !== 'accepted').length, accepted: work.filter(w => w.status === 'accepted').length, portfolio: portfolio.length, publicPortfolio: portfolio.filter(p => p.publicStatus === 'public').length },
        projects: work.filter(w => w.status !== 'accepted').map(workItemSummary),
        needsPortfolio: work.filter(w => w.status === 'accepted' && !portfolio.some(p => p.workItemId === w.id)).length,
        insights: await this.insights(work),
      };
    }
    const scope = user.role === 'partner' ? { ownerId: user.id } : user.role === 'reviewer' ? { reviewerId: user.id } : {};
    const briefs = await this.all<ClientBrief>(this.db.briefs, scope);
    const ids = briefs.map(b => b.id);
    const [apps, work] = ids.length
      ? await Promise.all([this.all<Application>(this.db.applications, { briefId: { $in: ids } }), this.all<WorkItem>(this.db.workItems, { briefId: { $in: ids } }).then(rows => this.db.withWorkRelations(rows))])
      : [[], []];
    const pendingUsers = user.role === 'admin' ? await this.db.users.countDocuments({ status: 'pending' }) : 0;
    return {
      role: user.role,
      counts: {
        briefs: briefs.length,
        published: briefs.filter(b => b.status === 'published').length,
        awaitingApproval: briefs.filter(b => b.status === 'submitted').length,
        drafts: briefs.filter(b => ['draft', 'changes_requested'].includes(b.status)).length,
        pendingApplications: apps.filter(a => a.status === 'pending').length,
        activeProjects: work.filter(w => w.status !== 'accepted').length,
        inReview: work.filter(w => w.status === 'in_review').length,
        accepted: work.filter(w => w.status === 'accepted').length,
        pendingUsers,
      },
      projects: work.filter(w => w.status !== 'accepted').sort((a, b) => (a.status === 'in_review' ? -1 : 1) - (b.status === 'in_review' ? -1 : 1)).slice(0, 6).map(workItemSummary),
      insights: await this.insights(work),
    };
  }
}
