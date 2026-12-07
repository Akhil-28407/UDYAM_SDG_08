export const ROLES = ['student', 'partner', 'reviewer', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** onboarding: verified email, profile not completed. pending: awaiting admin approval of a privileged role. */
export const USER_STATUSES = ['onboarding', 'pending', 'active', 'suspended'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const BRIEF_STATUSES = ['draft', 'submitted', 'changes_requested', 'published', 'closed'] as const;
export type BriefStatus = (typeof BRIEF_STATUSES)[number];

export const COMMITMENTS = ['paid', 'stipend', 'volunteer'] as const;
export type Commitment = (typeof COMMITMENTS)[number];

export const CONFIDENTIALITY = ['public', 'internal', 'confidential'] as const;
export type Confidentiality = (typeof CONFIDENTIALITY)[number];

export const APPLICATION_STATUSES = ['pending', 'accepted', 'declined', 'withdrawn'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const WORK_STATUSES = ['in_progress', 'in_review', 'changes_requested', 'accepted'] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

export const MILESTONE_STATES = ['pending', 'in_progress', 'completed'] as const;
export type MilestoneState = (typeof MILESTONE_STATES)[number];

export const REVIEW_DECISIONS = ['accepted', 'changes_requested'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const PORTFOLIO_STATUSES = ['private', 'public'] as const;
export type PortfolioStatus = (typeof PORTFOLIO_STATUSES)[number];

export const OPPORTUNITY_TYPES = ['internship', 'job', 'apprenticeship', 'referral', 'training', 'event'] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const OPPORTUNITY_STATUSES = ['draft', 'published', 'archived'] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

/** Current version of the portfolio publication consent text shown to students. */
export const CONSENT_VERSION = 'portfolio-consent-v1';
