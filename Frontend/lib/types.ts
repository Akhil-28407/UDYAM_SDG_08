export type Role = "student" | "partner" | "reviewer" | "admin";
export type UserStatus = "onboarding" | "pending" | "active" | "suspended";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  organization: string | null;
  headline: string | null;
  skills: string[] | null;
  locale: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface PersonRef {
  id: string;
  name: string;
  organization: string | null;
  role: Role;
  headline?: string | null;
  skills?: string[] | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export type BriefStatus = "draft" | "submitted" | "changes_requested" | "published" | "closed";
export type Commitment = "paid" | "stipend" | "volunteer";
export type Confidentiality = "public" | "internal" | "confidential";

export interface Brief {
  id: string;
  title: string;
  clientCode: string;
  organization: string;
  problem: string;
  scope: string;
  deliverable: string;
  skills: string[];
  acceptanceCriteria: string[];
  milestoneTemplate: { title: string; dueDate: string }[];
  commitment: Commitment;
  effortHours: number;
  teamSize: number;
  dueDate: string;
  applyBy: string;
  confidentiality: Confidentiality;
  status: BriefStatus;
  version: number;
  moderationNote?: string | null;
  owner: PersonRef | null;
  reviewer: PersonRef | null;
  applicationsOpen: boolean;
  stale: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  applicationCounts?: Partial<Record<ApplicationStatus, number>>;
}

export interface BriefDetail extends Brief {
  myApplication?: { id: string; status: ApplicationStatus; workItemId: string | null; createdAt: string; decisionNote: string | null } | null;
  teams?: WorkSummary[];
  applicationCount?: number;
  permissions: { canEdit: boolean; canSubmit: boolean; canModerate: boolean; canClose: boolean; canApply: boolean };
}

export type ApplicationStatus = "pending" | "accepted" | "declined" | "withdrawn";

export interface ApplicationItem {
  id: string;
  status: ApplicationStatus;
  motivation: string;
  sampleUrl: string | null;
  consentToShare: boolean;
  decisionNote: string | null;
  decidedAt: string | null;
  workItemId: string | null;
  createdAt: string;
  student: PersonRef;
  brief?: { id: string; title: string; organization: string; teamSize: number; reviewer: PersonRef | null };
  teams?: { id: string; teamCode: string; status: WorkStatus; members: number }[];
}

export type WorkStatus = "in_progress" | "in_review" | "changes_requested" | "accepted";
export type MilestoneState = "pending" | "in_progress" | "completed";

export interface WorkSummary {
  id: string;
  teamCode: string;
  status: WorkStatus;
  brief: { id: string; title: string; organization: string; dueDate: string; reviewer: PersonRef | null; owner: PersonRef | null; confidentiality: Confidentiality };
  members: PersonRef[];
  criteria: { met: number; total: number };
  milestones: { completed: number; total: number; next: { id: string; title: string; dueDate: string; state: MilestoneState } | null };
  progress: number;
  deliverableUrl: string | null;
  submittedAt: string | null;
  acceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Criterion { id: string; label: string; met: boolean }

export interface WorkDetail extends Omit<WorkSummary, "brief"> {
  brief: WorkSummary["brief"] & { problem: string; scope: string; deliverable: string; skills: string[]; version: number };
  scopeVersion: number;
  scopeChanged: boolean;
  criteriaList: Criterion[];
  milestoneList: { id: string; title: string; dueDate: string; state: MilestoneState; evidenceUrl: string | null; completedAt: string | null; position: number }[];
  handoverNote: string | null;
  checkIns: { id: string; kind: "update" | "blocker" | "question" | "system"; body: string; milestoneId: string | null; createdAt: string; author: PersonRef }[];
  reviews: { id: string; decision: "accepted" | "changes_requested"; feedback: string; rating: number | null; criteriaAssessment: Criterion[]; reviewedAt: string; reviewer: PersonRef; reviewerRole: string }[];
  readiness: { milestones: boolean; criteria: boolean; deliverable: boolean };
  viewer: { member: boolean; reviewer: boolean; owner: boolean; admin: boolean };
  permissions: { canEdit: boolean; canSubmit: boolean; canReview: boolean; canComment: boolean };
}

export interface PortfolioEntry {
  id: string;
  slug: string;
  title: string;
  summary: string;
  contribution: string | null;
  sanitizedUrl: string | null;
  skills: string[];
  publicStatus: "private" | "public";
  consentVersion?: string | null;
  publishedAt: string | null;
  createdAt: string;
  owner: PersonRef;
  project: { id: string; teamCode: string; acceptedAt: string | null; briefTitle: string; organization: string; deliverableUrl?: string | null; teamSize: number };
  verification: { reviewer: PersonRef | null; reviewedAt: string; rating: number | null; feedback: string; criteria: Criterion[] } | null;
}

export interface PortfolioMine {
  consentVersion: string;
  items: PortfolioEntry[];
  eligible: { id: string; teamCode: string; briefTitle: string; organization: string; acceptedAt: string | null; skills: string[]; deliverable: string; confidential: boolean }[];
}

export type OpportunityType = "internship" | "job" | "apprenticeship" | "referral" | "training" | "event";

export interface Opportunity {
  id: string;
  title: string;
  organization: string;
  type: OpportunityType;
  details: string;
  officialUrl: string;
  location: string | null;
  skills: string[];
  closesOn: string | null;
  reviewDue: string;
  status: "draft" | "published" | "archived";
  verifiedAt: string | null;
  verifiedBy: PersonRef | null;
  verificationNote: string | null;
  stale: boolean;
  closed: boolean;
  myInterest?: "saved" | "applied" | null;
  canVerify?: boolean;
  engagement?: { saved: number | string; applied: number | string };
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  href: string;
  readAt: string | null;
  createdAt: string;
}

export interface ActivityDay { date: string; checkIns: number; milestones: number; reviews: number; total: number }

export interface DashboardInsights {
  activity: ActivityDay[];
  activityWeekTotal: number;
  activityPrevWeekTotal: number;
  breakdown: Record<"in_progress" | "in_review" | "changes_requested" | "accepted", number>;
  upcoming: { id: string; title: string; dueDate: string; state: string; workItemId: string; teamCode: string }[];
  recent: { id: string; kind: "update" | "blocker" | "question"; body: string; createdAt: string; workItemId: string; teamCode: string; author: { id: string; name: string } | null }[];
}

export interface Dashboard {
  role: Role;
  counts: Record<string, number>;
  projects: WorkSummary[];
  needsPortfolio?: number;
  insights?: DashboardInsights;
}

export interface Stats {
  generatedAt: string;
  users: { byRole: Record<string, number>; byStatus: Record<string, number>; total: number };
  briefs: { byStatus: Record<string, number>; stale: number; total: number };
  applications: { byStatus: Record<string, number>; total: number };
  work: { byStatus: Record<string, number>; total: number };
  outcomes: {
    deliverablesAccepted: number;
    acceptanceRate: number;
    criteriaCompletion: number;
    reviewedArtefacts: number;
    publicArtefacts: number;
    reviewsRecorded: number;
    averageRating: number | null;
    averageFeedbackLength: number;
    verifiedApplications: number | string;
    firstPassAccepted: number;
  };
  opportunities: { published: number; stale: number; drafts: number };
  trend: { week: string; started: number; accepted: number; reviews: number }[];
  method: string;
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  actor: string;
  action: string;
  entity: string;
  entityId: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
}
