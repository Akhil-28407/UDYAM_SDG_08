import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowRight, BadgeCheck, Briefcase, CalendarClock, CalendarDays, ChevronRight, ClipboardCheck, Clock3, Compass, FilePlus2, Flag, FolderKanban, GalleryVerticalEnd, HelpCircle, Hourglass, Inbox, MessageSquareText, OctagonAlert, Rocket, Send, ShieldCheck, UserPlus, Users } from "lucide-react";
import { useUser } from "@/components/providers";
import { Avatar, AvatarStack, Banner, ButtonLink, Card, EmptyState, ErrorState, Progress, Skeleton, StatusBadge } from "@/components/ui";
import { ActivityChart, Donut, KpiCard, percentChange } from "@/components/charts";
import { get } from "@/lib/api";
import { dueLabel, firstName, formatDate, relativeTime, roleLabel, workStatus } from "@/lib/format";
import { useAsync, useDocumentTitle } from "@/lib/hooks";
import type { Dashboard, DashboardInsights, WorkSummary } from "@/lib/types";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function ProjectCard({ p }: { p: WorkSummary }) {
  return (
    <Link to={`/projects/${p.id}`} className="card card-hover project-card">
      <div className="row-between">
        <span className="mono muted">{p.teamCode}</span>
        <StatusBadge map={workStatus} value={p.status} />
      </div>
      <div>
        <h3>{p.brief.title}</h3>
        <p className="small muted" style={{ marginTop: 4 }}>{p.brief.organization}</p>
      </div>
      <div className="stack-sm">
        <div className="row-between small"><span className="muted">Progress</span><strong>{p.progress}%</strong></div>
        <Progress value={p.progress} tone={p.status === "accepted" ? "success" : undefined} />
      </div>
      {p.milestones.next ? (
        <div className="next"><CalendarClock /><span style={{ flex: 1, minWidth: 0 }}><strong>{p.milestones.next.title}</strong></span><span className="tiny muted">{dueLabel(p.milestones.next.dueDate)}</span></div>
      ) : p.status === "in_review" ? (
        <div className="next"><Hourglass /><span>Waiting for reviewer decision</span></div>
      ) : null}
      <div className="row-between">
        <AvatarStack names={p.members.map(m => m.name)} />
        <span className="tiny muted">{p.milestones.completed}/{p.milestones.total} milestones · {p.criteria.met}/{p.criteria.total} criteria</span>
      </div>
    </Link>
  );
}

function NextStep({ to, icon, title, text }: { to: string; icon: ReactNode; title: string; text: string }) {
  return (
    <Link to={to} className="next-step">
      <span className="ns-icon">{icon}</span>
      <span><strong>{title}</strong><small>{text}</small></span>
      <ChevronRight className="chev" />
    </Link>
  );
}

function PendingApproval() {
  const user = useUser();
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className="welcome">
        <div className="orb orb-1" /><div className="grid-lines" />
        <h1>Thanks, {firstName(user.name)} — you're almost in.</h1>
        <p>You asked to join as <strong>{roleLabel[user.role].toLowerCase()}</strong>. To keep client work safe, an administrator approves staff roles before they can publish briefs or review student work. You'll get an email as soon as it's done.</p>
      </div>
      <Card title="While you wait">
        <div className="next-steps">
          <NextStep to="/settings" icon={<Users />} title="Complete your profile" text="Add your organisation and a short headline reviewers will see." />
          <NextStep to="/showcase" icon={<BadgeCheck />} title="See verified student work" text="Browse the public showcase of accepted projects." />
        </div>
      </Card>
    </div>
  );
}

const STATUS_SLICES = [
  { key: "in_progress", label: "In progress", color: "var(--chart-1)" },
  { key: "in_review", label: "In review", color: "var(--chart-2)" },
  { key: "changes_requested", label: "Changes requested", color: "var(--chart-3)" },
  { key: "accepted", label: "Accepted", color: "var(--chart-4)" },
] as const;

const KIND_ICON = { update: <MessageSquareText />, question: <HelpCircle />, blocker: <OctagonAlert /> };

function Insights({ insights, loading }: { insights?: DashboardInsights; loading: boolean }) {
  if (loading || !insights) {
    return (
      <>
        <div className="dash-row"><Skeleton height={320} radius={24} /><Skeleton height={320} radius={24} /></div>
        <div className="dash-row even"><Skeleton height={260} radius={24} /><Skeleton height={260} radius={24} /></div>
      </>
    );
  }
  const total = Object.values(insights.breakdown).reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="dash-row">
        <section className="panel" aria-labelledby="act-h">
          <div className="panel-head">
            <div><h2 id="act-h">Delivery activity</h2><p>Check-ins, completed milestones and reviews · last 7 days</p></div>
            <span className="pill-tag"><CalendarDays />This week · {insights.activityWeekTotal}</span>
          </div>
          <ActivityChart days={insights.activity} />
        </section>
        <section className="panel" aria-labelledby="status-h">
          <div className="panel-head">
            <div><h2 id="status-h">Project status</h2><p>{total ? "All teams you can see" : "No teams yet"}</p></div>
            <Link to="/projects" className="see-link">See all</Link>
          </div>
          <Donut slices={STATUS_SLICES.map(s => ({ ...s, value: insights.breakdown[s.key] ?? 0 }))} centerLabel={total === 1 ? "project" : "projects"} />
        </section>
      </div>
      <div className="dash-row even">
        <section className="panel tilt-l" aria-labelledby="up-h">
          <div className="panel-head"><div><h2 id="up-h">Upcoming milestones</h2><p>Next deadlines across your teams</p></div><Link to="/projects" className="see-link">See all</Link></div>
          {insights.upcoming.length ? (
            <ul className="feed-list">
              {insights.upcoming.map(m => {
                const days = dueLabel(m.dueDate);
                const late = days.includes("overdue");
                return (
                  <li key={m.id}>
                    <Link to={`/projects/${m.workItemId}`}>
                      <span className={`feed-icon ${m.state === "in_progress" ? "sage" : ""}`}><Flag /></span>
                      <span className="feed-main"><b>{m.title}</b><small className="mono">{m.teamCode} · {formatDate(m.dueDate, { day: "numeric", month: "short" })}</small></span>
                      <span className={`due-chip ${late ? "late" : ""}`}>{days}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState icon={<Flag />} title="Nothing due" description="Open milestones from your teams will show here." />}
        </section>
        <section className="panel tilt-r" aria-labelledby="ci-h">
          <div className="panel-head"><div><h2 id="ci-h">Recent check-ins</h2><p>Updates, questions and blockers</p></div><Link to="/projects" className="see-link">See all</Link></div>
          {insights.recent.length ? (
            <ul className="feed-list">
              {insights.recent.map(c => (
                <li key={c.id}>
                  <Link to={`/projects/${c.workItemId}`}>
                    <Avatar name={c.author?.name ?? "?"} />
                    <span className="feed-main"><b>{c.author?.name ?? "Team member"} <span className="mono muted tiny">{c.teamCode}</span></b><small className="clamp-1">{c.body}</small></span>
                    <span className={`kind-chip ${c.kind}`} title={c.kind}>{KIND_ICON[c.kind]}<span className="hide-sm">{c.kind}</span></span>
                    <time className="tiny muted hide-sm" dateTime={c.createdAt}>{relativeTime(c.createdAt)}</time>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={<MessageSquareText />} title="No check-ins yet" description="Team updates appear here as soon as they're posted." />}
        </section>
      </div>
    </>
  );
}

function Toolbar({ children }: { children: ReactNode }) {
  const date = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return (
    <div className="dash-toolbar">
      <div><span className="eyebrow">Overview</span><p className="small muted">{greeting()} · {date}</p></div>
      <div className="actions">{children}</div>
    </div>
  );
}

export default function DashboardPage() {
  const user = useUser();
  useDocumentTitle("Dashboard");
  const { data, error, loading, reload } = useAsync(() => (user.status === "active" ? get<Dashboard>("/dashboard") : Promise.resolve(null)), [user.status]);

  if (user.status === "pending") return <PendingApproval />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const c = data?.counts ?? {};
  const ins = data?.insights;
  const week = ins ? { value: percentChange(ins.activityWeekTotal, ins.activityPrevWeekTotal), label: `Last week ${ins.activityPrevWeekTotal}` } : undefined;
  const kpiSkeleton = (k: string) => <div className="kpi" key={k}><Skeleton height={40} width={40} radius={20} /><Skeleton height={30} width="40%" /></div>;
  const kpis = (cards: ReactNode[]) => <div className="grid grid-4 stagger">{loading ? ["a", "b", "c", "d"].map(kpiSkeleton) : cards}</div>;

  if (user.role === "student") {
    return (
      <div className="stack dash" style={{ gap: 20 }}>
        <Toolbar>
          <ButtonLink to="/portfolio" variant="secondary" icon={<GalleryVerticalEnd />}>My portfolio</ButtonLink>
          <ButtonLink to="/briefs" variant="dark" icon={<Compass />}>Browse open briefs</ButtonLink>
        </Toolbar>
        {data?.needsPortfolio ? (
          <Banner tone="success" title={`You have ${data.needsPortfolio} accepted project${data.needsPortfolio > 1 ? "s" : ""} ready for your portfolio 🎉`} actions={<ButtonLink to="/portfolio" size="sm">Create case study</ButtonLink>}>Turn reviewer-accepted work into a verified case study.</Banner>
        ) : null}
        {kpis([
          <KpiCard key="a" label="Active projects" value={c.activeProjects ?? 0} icon={<FolderKanban />} to="/projects" note="In delivery" />,
          <KpiCard key="b" label="Pending applications" value={c.pendingApplications ?? 0} icon={<Clock3 />} tone="wheat" to="/briefs" note="Awaiting reviewer" />,
          <KpiCard key="c" label="Accepted outcomes" value={c.accepted ?? 0} icon={<BadgeCheck />} tone="lavender" to="/portfolio" note={`${c.publicPortfolio ?? 0} public in portfolio`} />,
          <KpiCard key="d" label="Team activity" value={ins?.activityWeekTotal ?? 0} icon={<Activity />} tone="sky" delta={week} />,
        ])}
        <Insights insights={ins} loading={loading} />
        <div className="split">
          <div className="stack">
            <div className="row-between"><h2 style={{ fontSize: 18 }}>Your active projects</h2><Link to="/projects" className="see-link">View all <ArrowRight size={14} /></Link></div>
            {loading ? <Skeleton height={200} radius={22} /> : data?.projects.length ? <div className="grid grid-2 stagger">{data.projects.map(p => <ProjectCard key={p.id} p={p} />)}</div> : (
              <div className="card"><EmptyState icon={<Rocket />} title="No active projects yet" description="When a reviewer accepts your application, your team workspace with milestones and acceptance criteria appears here." action={<ButtonLink to="/briefs">Find a brief</ButtonLink>} /></div>
            )}
          </div>
          <Card title="Your next steps" className="sticky">
            <div className="next-steps">
              <NextStep to="/briefs" icon={<Briefcase />} title={`${c.openBriefs ?? 0} open brief${c.openBriefs === 1 ? "" : "s"}`} text="Check scope, criteria, effort and dates." />
              <NextStep to="/projects" icon={<Send />} title="Post a useful check-in" text="Share progress, blockers and questions." />
              <NextStep to="/opportunities" icon={<Compass />} title="Explore verified opportunities" text="Internships, referrals and training." />
              <NextStep to="/settings" icon={<Users />} title="Add your skills" text="Reviewers see them on your applications." />
            </div>
          </Card>
        </div>
      </div>
    );
  }

  const isAdmin = user.role === "admin";
  const isPartner = user.role === "partner";
  return (
    <div className="stack dash" style={{ gap: 20 }}>
      <Toolbar>
        {isAdmin && <ButtonLink to="/admin" variant="secondary" icon={<ShieldCheck />}>Admin console</ButtonLink>}
        {isPartner ? <ButtonLink to="/briefs/new" variant="dark" icon={<FilePlus2 />}>Post a new brief</ButtonLink> : <ButtonLink to="/reviews" variant="dark" icon={<ClipboardCheck />}>Open review queue</ButtonLink>}
      </Toolbar>
      {isAdmin && (c.pendingUsers ?? 0) > 0 && <Banner tone="warning" title={`${c.pendingUsers} ${c.pendingUsers === 1 ? "person is" : "people are"} waiting for role approval`} actions={<ButtonLink to="/admin?tab=people" size="sm">Review</ButtonLink>}>Client partners and reviewers can't act until approved.</Banner>}
      {isAdmin && (c.awaitingApproval ?? 0) > 0 && <Banner tone="info" title={`${c.awaitingApproval} brief${c.awaitingApproval > 1 ? "s" : ""} awaiting approval`} actions={<ButtonLink to="/admin?tab=briefs" size="sm">Moderate</ButtonLink>}>Approve before they appear in the student catalogue.</Banner>}
      {kpis([
        <KpiCard key="a" label={isPartner ? "Your briefs" : isAdmin ? "All briefs" : "Assigned briefs"} value={c.briefs ?? 0} icon={<Briefcase />} to={isPartner ? "/briefs?tab=manage" : "/briefs"} note={`${c.published ?? 0} published · ${c.drafts ?? 0} drafts`} />,
        <KpiCard key="b" label="Pending applications" value={c.pendingApplications ?? 0} icon={<Inbox />} tone="wheat" to="/reviews" note={isPartner ? "Your reviewer decides" : "Need a decision"} />,
        <KpiCard key="c" label="Active projects" value={c.activeProjects ?? 0} icon={<FolderKanban />} tone="lavender" to="/projects" note={`${c.inReview ?? 0} awaiting review · ${c.accepted ?? 0} accepted`} />,
        <KpiCard key="d" label="Delivery activity" value={ins?.activityWeekTotal ?? 0} icon={<Activity />} tone="sky" delta={week} />,
      ])}
      <Insights insights={ins} loading={loading} />
      <div className="split">
        <div className="stack">
          <div className="row-between"><h2 style={{ fontSize: 18 }}>{isPartner ? "Delivery in progress" : "Projects needing attention"}</h2><Link to="/projects" className="see-link">All projects <ArrowRight size={14} /></Link></div>
          {loading ? <Skeleton height={200} radius={22} /> : data?.projects.length ? <div className="grid grid-2 stagger">{data.projects.map(p => <ProjectCard key={p.id} p={p} />)}</div> : (
            <div className="card"><EmptyState icon={<FolderKanban />} title="No active projects" description={isPartner ? "Once your brief is approved and the reviewer assigns students, delivery shows up here." : "Teams appear here when applications are accepted."} action={isPartner ? <ButtonLink to="/briefs/new">Post a brief</ButtonLink> : undefined} /></div>
          )}
        </div>
        <Card title="Quick actions" className="sticky">
          <div className="next-steps">
            {isPartner && <NextStep to="/briefs/new" icon={<FilePlus2 />} title="Post a brief" text="Scope, criteria, milestones and a reviewer." />}
            {isPartner && <NextStep to="/briefs?tab=manage" icon={<Briefcase />} title="Manage your briefs" text="Drafts, approvals and closed briefs." />}
            {!isPartner && <NextStep to="/reviews" icon={<ClipboardCheck />} title="Decide applications" text="Assign students to teams." />}
            {!isPartner && <NextStep to="/reviews?tab=submissions" icon={<BadgeCheck />} title="Review submissions" text="Accept or request changes." />}
            {isAdmin && <NextStep to="/admin?tab=people" icon={<UserPlus />} title="Approve people" text="Partners and reviewers awaiting access." />}
            <NextStep to="/opportunities?tab=manage" icon={<Compass />} title="Opportunity directory" text={isPartner ? "Suggest a verified opening." : "Verify and refresh listings."} />
          </div>
        </Card>
      </div>
    </div>
  );
}
