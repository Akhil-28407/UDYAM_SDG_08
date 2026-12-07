import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService, isDuplicateKey, like } from '../database/db.service';
import type { ClientBrief, PortfolioItem, Review, User, WorkItem } from '../database/models';
import { AuditService } from '../audit/audit.service';
import { CONSENT_VERSION } from '../common/enums';
import { personRef } from '../common/serializers';
import { cleanList, paginate, slugify } from '../common/util';
import { CreatePortfolioDto, PublishDto, UpdatePortfolioDto } from './portfolio.dto';

type Full = PortfolioItem & { owner: User; workItem: WorkItem & { brief: ClientBrief; members: User[] } };

@Injectable()
export class PortfolioService {
  constructor(private readonly db: DbService, private readonly audit: AuditService) {}

  /** Verification block: the accepted review that backs this artefact. */
  private async verification(workItemId: string) {
    const review = await this.db.findOne<Review>(this.db.reviews, { workItemId, decision: 'accepted' }, { reviewedAt: -1 });
    if (!review) return null;
    const [withReviewer] = await this.db.withReviewers([review]);
    return { reviewer: personRef(withReviewer.reviewer), reviewedAt: review.reviewedAt, rating: review.rating, feedback: review.feedback, criteria: review.criteriaAssessment };
  }

  private async serialize(p: Full, opts: { public?: boolean } = {}) {
    const brief = p.workItem.brief;
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      summary: p.summary,
      contribution: p.contribution,
      sanitizedUrl: p.sanitizedUrl,
      skills: p.skills ?? brief.skills,
      publicStatus: p.publicStatus,
      consentVersion: opts.public ? undefined : p.consentVersion,
      publishedAt: p.publishedAt,
      createdAt: p.createdAt,
      owner: { ...personRef(p.owner), headline: p.owner.headline },
      project: {
        id: p.workItem.id,
        teamCode: p.workItem.teamCode,
        acceptedAt: p.workItem.acceptedAt,
        briefTitle: brief.title,
        organization: brief.confidentiality === 'public' ? brief.organization : `Client ${brief.clientCode}`,
        deliverableUrl: opts.public ? undefined : p.workItem.deliverableUrl,
        teamSize: p.workItem.memberIds.length,
      },
      verification: await this.verification(p.workItemId),
    };
  }

  private async full(rows: PortfolioItem[]) {
    return (await this.db.withPortfolioRelations(rows)) as Full[];
  }

  private async one(id: string) {
    const p = await this.db.findById<PortfolioItem>(this.db.portfolio, id);
    return p ? (await this.full([p]))[0] : null;
  }

  private async findOwned(id: string, user: User) {
    const p = await this.one(id);
    if (!p) throw new NotFoundException('Portfolio item not found.');
    if (p.ownerId !== user.id && user.role !== 'admin') throw new ForbiddenException();
    return p;
  }

  async mine(user: User) {
    const items = await this.full(await this.db.find<PortfolioItem>(this.db.portfolio, { ownerId: user.id }, { sort: { createdAt: -1 } }));
    const accepted = await this.db.withWorkRelations(await this.db.find<WorkItem>(this.db.workItems, { memberIds: user.id, status: 'accepted' }));
    const used = new Set(items.map(i => i.workItemId));
    return {
      consentVersion: CONSENT_VERSION,
      items: await Promise.all(items.map(i => this.serialize(i))),
      eligible: accepted.filter(w => !used.has(w.id)).map(w => ({ id: w.id, teamCode: w.teamCode, briefTitle: w.brief.title, organization: w.brief.organization, acceptedAt: w.acceptedAt, skills: w.brief.skills, deliverable: w.brief.deliverable, confidential: w.brief.confidentiality === 'confidential' })),
    };
  }

  async create(user: User, dto: CreatePortfolioDto) {
    const w = await this.db.findById<WorkItem>(this.db.workItems, dto.workItemId);
    if (!w || !w.memberIds.includes(user.id)) throw new NotFoundException('Project not found.');
    if (w.status !== 'accepted') throw new ConflictException('Only reviewer-accepted work can become a portfolio artefact.');
    const dup = 'You already created a portfolio entry for this project.';
    if (await this.db.portfolio.exists({ workItemId: w.id, ownerId: user.id })) throw new ConflictException(dup);
    let p: PortfolioItem;
    try {
      p = await this.db.create<PortfolioItem>(this.db.portfolio, { ...dto, skills: dto.skills ? cleanList(dto.skills) : null, sanitizedUrl: dto.sanitizedUrl ?? null, contribution: dto.contribution || null, ownerId: user.id, slug: slugify(dto.title), publicStatus: 'private' });
    } catch (error) {
      if (isDuplicateKey(error)) throw new ConflictException(dup);
      throw error;
    }
    await this.audit.record(user, 'portfolio.created', 'portfolio', p.id);
    return this.serialize((await this.one(p.id))!);
  }

  async update(id: string, user: User, dto: UpdatePortfolioDto) {
    await this.findOwned(id, user);
    const set: Record<string, unknown> = { ...dto };
    if (dto.skills) set.skills = cleanList(dto.skills);
    await this.db.portfolio.updateOne({ _id: id }, { $set: set });
    await this.audit.record(user, 'portfolio.updated', 'portfolio', id);
    return this.serialize((await this.one(id))!);
  }

  async publish(id: string, user: User, dto: PublishDto) {
    const p = await this.findOwned(id, user);
    if (p.ownerId !== user.id) throw new ForbiddenException('Only the artefact owner can give publication consent.');
    if (p.workItem.brief.confidentiality === 'confidential') throw new ConflictException('The client marked this brief confidential, so it cannot be published publicly.');
    const now = new Date();
    // Atomic private → public transition (the DB validator also rejects public items without consent).
    const res = await this.db.portfolio.updateOne({ _id: id, publicStatus: 'private' }, { $set: { publicStatus: 'public', consentVersion: dto.consentVersion, consentAt: now, publishedAt: now } });
    if (!res.modifiedCount) throw new ConflictException('This item is already public.');
    await this.audit.record(user, 'portfolio.published', 'portfolio', id, { consentVersion: dto.consentVersion });
    return this.serialize((await this.one(id))!);
  }

  async unpublish(id: string, user: User) {
    await this.findOwned(id, user);
    await this.db.portfolio.updateOne({ _id: id }, { $set: { publicStatus: 'private' } });
    await this.audit.record(user, 'portfolio.unpublished', 'portfolio', id);
    return this.serialize((await this.one(id))!);
  }

  async remove(id: string, user: User) {
    await this.findOwned(id, user);
    await this.db.portfolio.deleteOne({ _id: id });
    await this.audit.record(user, 'portfolio.deleted', 'portfolio', id);
  }

  async publicList(page: number, limit: number, q?: string) {
    const filter: Record<string, unknown> = { publicStatus: 'public' };
    if (q) {
      const owners = (await this.db.users.find({ name: like(q) }, { _id: 1 }).lean()).map(u => u._id);
      filter.$or = [{ title: like(q) }, { summary: like(q) }, { skills: like(q) }, { ownerId: { $in: owners } }];
    }
    const { rows, total } = await this.db.page<PortfolioItem>(this.db.portfolio, filter, { publishedAt: -1 }, page, limit);
    return paginate(await Promise.all((await this.full(rows)).map(r => this.serialize(r, { public: true }))), total, page, limit);
  }

  async publicBySlug(slug: string) {
    const p = await this.db.findOne<PortfolioItem>(this.db.portfolio, { slug, publicStatus: 'public' });
    if (!p) throw new NotFoundException('This portfolio item is private or does not exist.');
    return this.serialize((await this.full([p]))[0], { public: true });
  }
}
