import type { BriefStatus, MilestoneState, OpportunityType, Role, WorkStatus } from "./types";

export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info" | "accent";

export function formatDate(value?: string | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", opts).format(date);
}

export function relativeTime(value?: string | null) {
  if (!value) return "";
  const diff = Date.now() - new Date(value).getTime();
  const abs = Math.abs(diff);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [[60_000, "second"], [3_600_000, "minute"], [86_400_000, "hour"], [604_800_000, "day"], [2_629_800_000, "week"], [31_557_600_000, "month"], [Infinity, "year"]];
  const sizes = [1000, 60_000, 3_600_000, 86_400_000, 604_800_000, 2_629_800_000, 31_557_600_000];
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (let i = 0; i < units.length; i++) {
    if (abs < units[i][0]) return rtf.format(-Math.round(diff / sizes[i]), units[i][1]);
  }
  return formatDate(value);
}

export function daysUntil(ymd?: string | null) {
  if (!ymd) return null;
  const target = new Date(`${ymd}T00:00:00`).getTime();
  const now = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00").getTime();
  return Math.round((target - now) / 86_400_000);
}

export function dueLabel(ymd?: string | null) {
  const days = daysUntil(ymd);
  if (days === null) return "No date";
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `${days} days left`;
}

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export const roleLabel: Record<Role, string> = { student: "Student", partner: "Client partner", reviewer: "Reviewer", admin: "Administrator" };

export const briefStatus: Record<BriefStatus, [string, Tone]> = {
  draft: ["Draft", "neutral"],
  submitted: ["Awaiting approval", "warning"],
  changes_requested: ["Changes requested", "danger"],
  published: ["Published", "success"],
  closed: ["Closed", "neutral"],
};

export const workStatus: Record<WorkStatus, [string, Tone]> = {
  in_progress: ["In progress", "brand"],
  in_review: ["In review", "warning"],
  changes_requested: ["Changes requested", "danger"],
  accepted: ["Accepted", "success"],
};

export const milestoneState: Record<MilestoneState, [string, Tone]> = {
  pending: ["Not started", "neutral"],
  in_progress: ["In progress", "brand"],
  completed: ["Completed", "success"],
};

export const applicationStatus: Record<string, [string, Tone]> = {
  pending: ["Pending review", "warning"],
  accepted: ["Accepted", "success"],
  declined: ["Not selected", "neutral"],
  withdrawn: ["Withdrawn", "neutral"],
};

export const commitmentLabel = { paid: "Paid", stipend: "Stipend", volunteer: "Volunteer" } as const;

export const opportunityType: Record<OpportunityType, string> = {
  internship: "Internship",
  job: "Job",
  apprenticeship: "Apprenticeship",
  referral: "Referral",
  training: "Training",
  event: "Event",
};

export const initials = (name?: string | null) =>
  (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]!.toUpperCase())
    .join("");

/** Deterministic pleasant avatar hue per name. */
export function avatarHue(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  const hues = [176, 199, 214, 32, 262, 340, 150, 12];
  return hues[Math.abs(hash) % hues.length];
}

/** First name for greetings, skipping honorifics such as "Dr." or "Prof.". */
export function firstName(name?: string | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const rest = parts.filter(p => !/^(dr|prof|mr|mrs|ms|miss|shri|smt)\.?$/i.test(p));
  return rest[0] ?? parts[0] ?? "there";
}
