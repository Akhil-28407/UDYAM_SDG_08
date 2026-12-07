import type { ClientBrief, User, WorkItem } from '../database/models';
import { isPast } from './util';

/** Public-safe person reference — never includes email or contact data. */
export const personRef = (u?: User | null) => (u ? { id: u.id, name: u.name, organization: u.organization, role: u.role } : null);

export function serializeBrief(b: ClientBrief, opts: { privileged?: boolean } = {}) {
  const showOrg = opts.privileged || b.confidentiality === 'public';
  return {
    id: b.id,
    title: b.title,
    clientCode: b.clientCode,
    organization: showOrg ? b.organization : `Client ${b.clientCode}`,
    problem: b.problem,
    scope: b.scope,
    deliverable: b.deliverable,
    skills: b.skills,
    acceptanceCriteria: b.acceptanceCriteria,
    milestoneTemplate: b.milestoneTemplate,
    commitment: b.commitment,
    effortHours: b.effortHours,
    teamSize: b.teamSize,
    dueDate: b.dueDate,
    applyBy: b.applyBy,
    confidentiality: b.confidentiality,
    status: b.status,
    version: b.version,
    moderationNote: opts.privileged ? b.moderationNote : undefined,
    owner: personRef(b.owner),
    reviewer: personRef(b.reviewer),
    applicationsOpen: b.status === 'published' && !isPast(b.applyBy),
    stale: b.status === 'published' && isPast(b.dueDate),
    publishedAt: b.publishedAt,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

export function workItemSummary(w: WorkItem & { brief: ClientBrief; members: User[] }) {
  const criteriaMet = w.criteria.filter(c => c.met).length;
  const milestones = w.milestones ?? [];
  const done = milestones.filter(m => m.state === 'completed').length;
  return {
    id: w.id,
    teamCode: w.teamCode,
    status: w.status,
    brief: { id: w.brief.id, title: w.brief.title, organization: w.brief.organization, dueDate: w.brief.dueDate, reviewer: personRef(w.brief.reviewer), owner: personRef(w.brief.owner), confidentiality: w.brief.confidentiality },
    members: w.members.map(personRef),
    criteria: { met: criteriaMet, total: w.criteria.length },
    milestones: { completed: done, total: milestones.length, next: milestones.filter(m => m.state !== 'completed').sort((a, b) => a.position - b.position)[0] ?? null },
    progress: Math.round(((criteriaMet + done) / Math.max(1, w.criteria.length + milestones.length)) * 100),
    deliverableUrl: w.deliverableUrl,
    submittedAt: w.submittedAt,
    acceptedAt: w.acceptedAt,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}
