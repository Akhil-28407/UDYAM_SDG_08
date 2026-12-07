/**
 * MongoDB data model (Mongoose). Documents use UUID strings as `_id` (exposed as `id`), matching the
 * blueprint's `uuid id PK` design and keeping API ids stable. Relations are stored as id references
 * (`ownerId`, `briefId`, `memberIds`…) and resolved by DbService; milestones are embedded in their
 * work item because they are owned by it and change together.
 */
import { randomUUID } from 'node:crypto';
import { Schema } from 'mongoose';
import type {
  ApplicationStatus, BriefStatus, Commitment, Confidentiality, MilestoneState, OpportunityStatus, OpportunityType,
  PortfolioStatus, ReviewDecision, Role, UserStatus, WorkStatus,
} from '../common/enums';

/* ---------- Domain types (plain objects returned by DbService) ---------- */

interface Base { id: string }
interface Timestamped { createdAt: Date; updatedAt: Date }

export interface User extends Base, Timestamped {
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  organization: string | null;
  headline: string | null;
  skills: string[] | null;
  locale: string;
  lastLoginAt: Date | null;
  anonymizedAt?: Date | null;
}

export interface OtpCode extends Base {
  email: string;
  /** HMAC-SHA256 of the code; the plain code is never stored. */
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
  requestIp: string | null;
  createdAt: Date;
}

export interface MilestoneTemplate { title: string; dueDate: string }

export interface ClientBrief extends Base, Timestamped {
  title: string;
  /** Pseudonymous client code (e.g. KLU-CSE-01); organisation name is shown only when public. */
  clientCode: string;
  organization: string;
  problem: string;
  scope: string;
  deliverable: string;
  skills: string[];
  acceptanceCriteria: string[];
  milestoneTemplate: MilestoneTemplate[];
  commitment: Commitment;
  effortHours: number;
  teamSize: number;
  /** YYYY-MM-DD */
  dueDate: string;
  /** YYYY-MM-DD — applications close after this date. */
  applyBy: string;
  confidentiality: Confidentiality;
  status: BriefStatus;
  moderationNote: string | null;
  version: number;
  ownerId: string;
  reviewerId: string | null;
  publishedAt: Date | null;
  owner?: User | null;
  reviewer?: User | null;
}

export interface Application extends Base {
  briefId: string;
  studentId: string;
  motivation: string;
  sampleUrl: string | null;
  consentToShare: boolean;
  status: ApplicationStatus;
  decisionNote: string | null;
  decidedById: string | null;
  decidedAt: Date | null;
  workItemId: string | null;
  createdAt: Date;
  student?: User;
  brief?: ClientBrief;
}

export interface CriterionState { id: string; label: string; met: boolean }

export interface Milestone extends Base {
  workItemId: string;
  position: number;
  title: string;
  dueDate: string;
  state: MilestoneState;
  evidenceUrl: string | null;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface WorkItem extends Base, Timestamped {
  briefId: string;
  teamCode: string;
  status: WorkStatus;
  /** Brief version the team committed to. */
  scopeVersion: number;
  criteria: CriterionState[];
  deliverableUrl: string | null;
  handoverNote: string | null;
  memberIds: string[];
  milestones: Milestone[];
  submittedAt: Date | null;
  acceptedAt: Date | null;
  brief?: ClientBrief;
  members?: User[];
}

export interface CheckIn extends Base {
  workItemId: string;
  milestoneId: string | null;
  authorId: string;
  kind: 'update' | 'blocker' | 'question' | 'system';
  body: string;
  createdAt: Date;
  author?: User | null;
}

export interface Review extends Base {
  workItemId: string;
  reviewerId: string;
  reviewerRole: string;
  decision: ReviewDecision;
  feedback: string;
  /** Reviewer's verified view of each acceptance criterion at decision time. */
  criteriaAssessment: CriterionState[];
  /** 1-5 overall quality rating given by the reviewer (verified value, not an estimate). */
  rating: number | null;
  reviewedAt: Date;
  reviewer?: User | null;
  workItem?: WorkItem;
}

export interface PortfolioItem extends Base, Timestamped {
  workItemId: string;
  ownerId: string;
  title: string;
  summary: string;
  contribution: string | null;
  sanitizedUrl: string | null;
  skills: string[] | null;
  publicStatus: PortfolioStatus;
  consentVersion: string | null;
  consentAt: Date | null;
  slug: string;
  publishedAt: Date | null;
  owner?: User;
  workItem?: WorkItem;
}

export interface Opportunity extends Base, Timestamped {
  title: string;
  organization: string;
  type: OpportunityType;
  details: string;
  officialUrl: string;
  location: string | null;
  skills: string[] | null;
  /** YYYY-MM-DD — applications close. */
  closesOn: string | null;
  /** YYYY-MM-DD — the listing must be re-verified by this date or it is flagged stale. */
  reviewDue: string;
  status: OpportunityStatus;
  verificationNote: string | null;
  verifiedById: string | null;
  verifiedAt: Date | null;
  createdById: string | null;
  verifiedBy?: User | null;
}

export interface OpportunityInterest extends Base, Timestamped {
  opportunityId: string;
  userId: string;
  /** saved: bookmarked; applied: student self-reported applying (tracked only with consent). */
  status: 'saved' | 'applied';
  consentToTrack: boolean;
  opportunity?: Opportunity;
}

export interface Notification extends Base {
  userId: string;
  title: string;
  body: string;
  href: string;
  readAt: Date | null;
  createdAt: Date;
}

/** Append-only change history: who did what to which record, and when. Never stores secrets or free text payloads. */
export interface AuditLog extends Base {
  actorId: string | null;
  actorRole: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  meta: Record<string, unknown> | null;
  createdAt: Date;
}

/* ---------- Schemas ---------- */

const id = { type: String, default: () => randomUUID() };
const str = (required = true) => ({ type: String, required, ...(required ? {} : { default: null }) });
const date = { type: Date, default: null };
const opts = (collection: string, timestamps: boolean | { createdAt: string; updatedAt: boolean | string } = true) => ({ collection, timestamps, versionKey: false as const, autoIndex: false, id: false });

const UserSchema = new Schema({
  _id: id, email: str(), name: { type: String, default: '' }, role: { type: String, default: 'student' }, status: { type: String, default: 'onboarding' },
  organization: str(false), headline: str(false), skills: { type: [String], default: null }, locale: { type: String, default: 'en' },
  lastLoginAt: date, anonymizedAt: date,
}, opts('users'));

const OtpSchema = new Schema({
  _id: id, email: str(), codeHash: str(), expiresAt: { type: Date, required: true }, attempts: { type: Number, default: 0 },
  consumedAt: date, requestIp: str(false),
}, opts('otp_codes', { createdAt: 'createdAt', updatedAt: false }));

const BriefSchema = new Schema({
  _id: id, title: str(), clientCode: str(), organization: str(), problem: str(), scope: str(), deliverable: str(),
  skills: { type: [String], default: [] }, acceptanceCriteria: { type: [String], default: [] },
  milestoneTemplate: { type: [{ _id: false, title: String, dueDate: String }], default: [] },
  commitment: str(), effortHours: { type: Number, required: true }, teamSize: { type: Number, default: 4 },
  dueDate: str(), applyBy: str(), confidentiality: { type: String, default: 'public' }, status: { type: String, default: 'draft' },
  moderationNote: str(false), version: { type: Number, default: 1 }, ownerId: str(), reviewerId: str(false), publishedAt: date,
}, opts('client_briefs'));

const ApplicationSchema = new Schema({
  _id: id, briefId: str(), studentId: str(), motivation: str(), sampleUrl: str(false), consentToShare: { type: Boolean, default: false },
  status: { type: String, default: 'pending' }, decisionNote: str(false), decidedById: str(false), decidedAt: date, workItemId: str(false),
}, opts('applications', { createdAt: 'createdAt', updatedAt: false }));

const MilestoneSchema = new Schema({
  _id: id, position: { type: Number, default: 0 }, title: str(), dueDate: str(), state: { type: String, default: 'pending' },
  evidenceUrl: str(false), completedAt: date,
}, { timestamps: { createdAt: false, updatedAt: 'updatedAt' }, versionKey: false, id: false });

const WorkItemSchema = new Schema({
  _id: id, briefId: str(), teamCode: str(), status: { type: String, default: 'in_progress' }, scopeVersion: { type: Number, default: 1 },
  criteria: { type: [{ _id: false, id: String, label: String, met: Boolean }], default: [] },
  deliverableUrl: str(false), handoverNote: str(false), memberIds: { type: [String], default: [] },
  milestones: { type: [MilestoneSchema], default: [] }, submittedAt: date, acceptedAt: date,
}, opts('work_items'));

const CheckInSchema = new Schema({
  _id: id, workItemId: str(), milestoneId: str(false), authorId: str(), kind: { type: String, default: 'update' }, body: str(),
}, opts('check_ins', { createdAt: 'createdAt', updatedAt: false }));

const ReviewSchema = new Schema({
  _id: id, workItemId: str(), reviewerId: str(), reviewerRole: str(), decision: str(), feedback: str(),
  criteriaAssessment: { type: [{ _id: false, id: String, label: String, met: Boolean }], default: [] }, rating: { type: Number, default: null },
}, opts('reviews', { createdAt: 'reviewedAt', updatedAt: false }));

const PortfolioSchema = new Schema({
  _id: id, workItemId: str(), ownerId: str(), title: str(), summary: str(), contribution: str(false), sanitizedUrl: str(false),
  skills: { type: [String], default: null }, publicStatus: { type: String, default: 'private' }, consentVersion: str(false), consentAt: date,
  slug: str(), publishedAt: date,
}, opts('portfolio_items'));

const OpportunitySchema = new Schema({
  _id: id, title: str(), organization: str(), type: str(), details: str(), officialUrl: str(), location: str(false),
  skills: { type: [String], default: null }, closesOn: str(false), reviewDue: str(), status: { type: String, default: 'draft' },
  verificationNote: str(false), verifiedById: str(false), verifiedAt: date, createdById: str(false),
}, opts('opportunities'));

const InterestSchema = new Schema({
  _id: id, opportunityId: str(), userId: str(), status: str(), consentToTrack: { type: Boolean, default: false },
}, opts('opportunity_interests'));

const NotificationSchema = new Schema({
  _id: id, userId: str(), title: str(), body: str(), href: str(), readAt: date,
}, opts('notifications', { createdAt: 'createdAt', updatedAt: false }));

const AuditSchema = new Schema({
  _id: id, actorId: str(false), actorRole: str(false), action: str(), entity: str(), entityId: str(false), meta: { type: Schema.Types.Mixed, default: null },
}, opts('audit_logs', { createdAt: 'createdAt', updatedAt: false }));

export const MODELS = [
  { name: 'User', schema: UserSchema },
  { name: 'OtpCode', schema: OtpSchema },
  { name: 'ClientBrief', schema: BriefSchema },
  { name: 'Application', schema: ApplicationSchema },
  { name: 'WorkItem', schema: WorkItemSchema },
  { name: 'CheckIn', schema: CheckInSchema },
  { name: 'Review', schema: ReviewSchema },
  { name: 'PortfolioItem', schema: PortfolioSchema },
  { name: 'Opportunity', schema: OpportunitySchema },
  { name: 'OpportunityInterest', schema: InterestSchema },
  { name: 'Notification', schema: NotificationSchema },
  { name: 'AuditLog', schema: AuditSchema },
] as const;
