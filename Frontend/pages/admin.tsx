import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Activity, BadgeCheck, Briefcase, CheckCircle2, ClipboardList, Download, FileSpreadsheet, Gauge, GalleryVerticalEnd, Info, MessageSquareText, Search, ShieldCheck, Star, UserCheck, UserX, Users } from "lucide-react";
import { useToast, useUser } from "@/components/providers";
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Pager, Skeleton, SkeletonCards, StatCard, StatusBadge, Tabs } from "@/components/ui";
import { API_BASE, get, patch, post, qs } from "@/lib/api";
import { briefStatus, formatDate, relativeTime, roleLabel, workStatus } from "@/lib/format";
import { useAsync, useDebounced, useDocumentTitle } from "@/lib/hooks";
import type { AuditEntry, Brief, Page, Role, Stats, User } from "@/lib/types";

type Tab = "overview" | "people" | "briefs" | "audit" | "exports";

function HBars({ data, labels }: { data: Record<string, number>; labels?: Record<string, string> }) {
  const entries = Object.entries(data);
  const max = Math.max(1, ...entries.map(([, n]) => n));
  if (!entries.length) return <p className="small muted">No records yet.</p>;
  return (
    <div className="hbar">
      {entries.map(([k, n], i) => (
        <div className="hbar-row" key={k}>
          <span className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{labels?.[k] ?? k.replace(/_/g, " ")}</span>
          <div className="track"><div className="fill" style={{ width: `${(n / max) * 100}%`, animationDelay: `${i * 60}ms` }} /></div>
          <span className="n">{n}</span>
        </div>
      ))}
    </div>
  );
}

function Trend({ trend }: { trend: Stats["trend"] }) {
  const max = Math.max(1, ...trend.flatMap(t => [t.started, t.accepted, t.reviews]));
  return (
    <>
      <div className="bar-chart" role="img" aria-label="Weekly projects started, accepted and reviews over the last 8 weeks">
        {trend.map((t, i) => (
          <div className="col" key={t.week}>
            <div className="bars">
              <span className="bar a" style={{ height: `${(t.started / max) * 100}%`, animationDelay: `${i * 50}ms` }} title={`${t.started} started`} />
              <span className="bar b" style={{ height: `${(t.accepted / max) * 100}%`, animationDelay: `${i * 50 + 20}ms` }} title={`${t.accepted} accepted`} />
              <span className="bar c" style={{ height: `${(t.reviews / max) * 100}%`, animationDelay: `${i * 50 + 40}ms` }} title={`${t.reviews} reviews`} />
            </div>
            <span className="x">{formatDate(t.week, { day: "numeric", month: "short" })}</span>
          </div>
        ))}
      </div>
      <div className="legend" style={{ marginTop: 12 }}><span><i style={{ background: "var(--brand-500)" }} />Projects started</span><span><i style={{ background: "var(--accent-500)" }} />Deliverables accepted</span><span><i style={{ background: "var(--info-600)", opacity: .75 }} />Reviews recorded</span></div>
    </>
  );
}

function Overview() {
  const { data: s, error, loading, reload } = useAsync(() => get<Stats>("/admin/stats"), []);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !s) return <SkeletonCards count={4} height={120} />;
  const o = s.outcomes;
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="grid grid-4 stagger">
        <StatCard label="Deliverables accepted" value={o.deliverablesAccepted} note={`${o.acceptanceRate}% of all projects`} icon={<BadgeCheck />} tone="success" />
        <StatCard label="Criteria completion" value={`${o.criteriaCompletion}%`} note="Across all acceptance criteria" icon={<CheckCircle2 />} />
        <StatCard label="Reviewed portfolio artefacts" value={o.reviewedArtefacts} note={`${o.publicArtefacts} published with consent`} icon={<GalleryVerticalEnd />} tone="info" />
        <StatCard label="Verified applications" value={o.verifiedApplications} note="Tracked with consent · counts under 5 shown as <5" icon={<Briefcase />} tone="accent" />
      </div>
      <div className="grid grid-4 stagger">
        <StatCard label="Reviews recorded" value={o.reviewsRecorded} note={`${o.firstPassAccepted} accepted first time`} icon={<ClipboardList />} />
        <StatCard label="Average rating" value={o.averageRating ?? "—"} note="Reviewer quality score (1–5)" icon={<Star />} tone="warning" />
        <StatCard label="Feedback depth" value={o.averageFeedbackLength} note="Avg. characters per review" icon={<MessageSquareText />} tone="info" />
        <StatCard label="Stale records" value={s.briefs.stale + s.opportunities.stale} note={`${s.briefs.stale} briefs · ${s.opportunities.stale} listings`} icon={<Gauge />} tone="warning" />
      </div>
      <div className="grid grid-2">
        <Card title="Activity — last 8 weeks"><Trend trend={s.trend} /></Card>
        <Card title="Projects by status"><HBars data={s.work.byStatus} labels={Object.fromEntries(Object.entries(workStatus).map(([k, [l]]) => [k, l]))} /></Card>
        <Card title="Briefs by status"><HBars data={s.briefs.byStatus} labels={Object.fromEntries(Object.entries(briefStatus).map(([k, [l]]) => [k, l]))} /></Card>
        <Card title="People by role"><HBars data={s.users.byRole} labels={roleLabel} /></Card>
      </div>
      <div className="banner banner-info"><Info /><div><strong>Method & limits</strong>{s.method} Generated {formatDate(s.generatedAt, { dateStyle: "medium", timeStyle: "short" } as Intl.DateTimeFormatOptions)}.</div></div>
    </div>
  );
}

function People() {
  const me = useUser();
  const { notify, error: toastError } = useToast();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const search = useDebounced(q);
  const pending = useAsync(() => get<User[]>("/users?status=pending"), []);
  const all = useAsync(() => get<User[]>(`/users${qs({ q: search, role })}`), [search, role]);
  const [busy, setBusy] = useState("");

  async function act(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    try { await fn(); notify("success", msg); pending.reload(); all.reload(); } catch (err) { toastError(err); } finally { setBusy(""); }
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <Card title="Waiting for approval" description="Client partners and reviewers can't publish briefs or review work until approved.">
        {pending.loading ? <Skeleton height={60} /> : pending.data?.length ? (
          <div className="stack-sm">
            {pending.data.map(u => (
              <div key={u.id} className="next-step" style={{ cursor: "default" }}>
                <Avatar name={u.name} />
                <span style={{ flex: 1, minWidth: 0 }}><strong>{u.name} <Badge tone="warning">{roleLabel[u.role]}</Badge></strong><small>{u.email} · {u.organization ?? "No organisation"} · joined {relativeTime(u.createdAt)}</small>{u.headline && <small style={{ display: "block" }}>{u.headline}</small>}</span>
                <Button size="sm" variant="secondary" icon={<UserX />} loading={busy === `d-${u.id}`} onClick={() => act(`d-${u.id}`, () => post(`/users/${u.id}/decline`), "Role declined — account set to student")}>Decline</Button>
                <Button size="sm" icon={<UserCheck />} loading={busy === `a-${u.id}`} onClick={() => act(`a-${u.id}`, () => post(`/users/${u.id}/approve`), `${u.name} approved`)}>Approve</Button>
              </div>
            ))}
          </div>
        ) : <p className="small muted row" style={{ gap: 6 }}><CheckCircle2 size={16} color="var(--success-600)" />No one is waiting. Nice.</p>}
      </Card>
      <Card title="All people" pad={false} actions={
        <div className="row wrap">
          <div className="input-icon" style={{ width: 240 }}><Search /><input className="input" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} aria-label="Search people" /></div>
          <select className="select" style={{ width: 160 }} value={role} onChange={e => setRole(e.target.value)} aria-label="Role filter"><option value="all">All roles</option>{Object.entries(roleLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </div>
      }>
        {all.error ? <ErrorState error={all.error} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Person</th><th>Role</th><th>Status</th><th className="hide-sm">Last sign-in</th><th /></tr></thead>
              <tbody>
                {(all.data ?? []).map(u => (
                  <tr key={u.id}>
                    <td><div className="row"><Avatar name={u.name || u.email} size="sm" /><div><strong className="small">{u.name || "—"}</strong><div className="tiny muted">{u.email}</div></div></div></td>
                    <td>
                      <select className="select" style={{ minHeight: 34, padding: "4px 30px 4px 10px", fontSize: 13, width: 150 }} value={u.role} disabled={u.id === me.id || busy === `r-${u.id}`} aria-label={`Role for ${u.name}`}
                        onChange={e => act(`r-${u.id}`, () => patch(`/users/${u.id}`, { role: e.target.value as Role }), "Role updated")}>
                        {Object.entries(roleLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </td>
                    <td><Badge tone={u.status === "active" ? "success" : u.status === "pending" ? "warning" : u.status === "suspended" ? "danger" : "neutral"} dot>{u.status}</Badge></td>
                    <td className="hide-sm small muted">{u.lastLoginAt ? relativeTime(u.lastLoginAt) : "Never"}</td>
                    <td style={{ textAlign: "right" }}>
                      {u.id !== me.id && (u.status === "suspended"
                        ? <Button size="sm" variant="secondary" loading={busy === `s-${u.id}`} onClick={() => act(`s-${u.id}`, () => patch(`/users/${u.id}`, { status: "active" }), "Reactivated")}>Reactivate</Button>
                        : u.status === "active" && <Button size="sm" variant="ghost" loading={busy === `s-${u.id}`} onClick={() => act(`s-${u.id}`, () => patch(`/users/${u.id}`, { status: "suspended" }), "Suspended")}>Suspend</Button>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function BriefQueue() {
  const { data, error, loading, reload } = useAsync(() => get<Page<Brief>>("/briefs/manage?status=submitted&limit=50"), []);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading) return <SkeletonCards count={2} />;
  return data?.items.length ? (
    <div className="stack-sm stagger">
      {data.items.map(b => (
        <Link key={b.id} to={`/briefs/${b.id}`} className="next-step">
          <span className="ns-icon"><Briefcase /></span>
          <span style={{ flex: 1, minWidth: 0 }}><strong>{b.title}</strong><small>{b.organization} · by {b.owner?.name} · reviewer {b.reviewer?.name ?? "—"} · updated {relativeTime(b.updatedAt)}</small></span>
          <StatusBadge map={briefStatus} value={b.status} />
          <span className="btn btn-sm">Review</span>
        </Link>
      ))}
    </div>
  ) : <div className="card"><EmptyState icon={<ShieldCheck />} title="No briefs awaiting approval" description="Submitted briefs from client partners appear here for moderation." /></div>;
}

function AuditLog() {
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState("");
  const { data, error, loading } = useAsync(() => get<Page<AuditEntry>>(`/admin/audit${qs({ page, limit: 25, entity })}`), [page, entity]);
  return (
    <Card title="Audit history" description="Who did what, and when. Free text and secrets are never logged." pad={false}
      actions={<select className="select" style={{ width: 180 }} value={entity} onChange={e => { setEntity(e.target.value); setPage(1); }} aria-label="Entity filter"><option value="">All records</option>{["user", "brief", "application", "work_item", "milestone", "portfolio", "opportunity"].map(e => <option key={e} value={e}>{e.replace("_", " ")}</option>)}</select>}>
      {error ? <ErrorState error={error} /> : loading && !data ? <div className="card-body"><Skeleton height={200} /></div> : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Actor</th><th>Action</th><th className="hide-sm">Record</th></tr></thead>
              <tbody>
                {data?.items.map(a => (
                  <tr key={a.id}>
                    <td className="small muted" title={a.createdAt}>{relativeTime(a.createdAt)}</td>
                    <td className="small"><strong>{a.actor}</strong>{a.actorRole && <span className="muted"> · {a.actorRole}</span>}</td>
                    <td><span className="mono">{a.action}</span></td>
                    <td className="hide-sm mono muted">{a.entity}{a.entityId ? ` · ${a.entityId.slice(0, 8)}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && <div style={{ paddingBottom: 16 }}><Pager page={data.page} pages={data.pages} onChange={setPage} /></div>}
        </>
      )}
    </Card>
  );
}

function Exports() {
  const sets = [
    { id: "briefs", title: "Client briefs", text: "Status, commitment, effort, dates. Client codes only." },
    { id: "work-items", title: "Projects", text: "Team codes, criteria & milestone completion, submission and acceptance dates." },
    { id: "reviews", title: "Reviews", text: "Decisions, ratings, criteria met and feedback length — no feedback text." },
    { id: "opportunities", title: "Opportunities", text: "Listings with verification and staleness status." },
  ];
  return (
    <div className="stack">
      <div className="banner banner-brand"><ShieldCheck /><div><strong>Pseudonymous exports</strong>CSV files contain team and client codes — no emails or personal contact data. Formula-like cells are neutralised for spreadsheet safety.</div></div>
      <div className="grid grid-2 stagger">
        {sets.map(s => (
          <div key={s.id} className="card card-pad row" style={{ alignItems: "flex-start", gap: 14 }}>
            <span className="stat-icon info" style={{ width: 42, height: 42, borderRadius: 12, display: "grid", placeItems: "center", background: "var(--info-50)", color: "var(--info-600)", flexShrink: 0 }}><FileSpreadsheet size={20} /></span>
            <div style={{ flex: 1 }}><strong>{s.title}</strong><p className="small muted" style={{ margin: "4px 0 12px" }}>{s.text}</p><a className="btn btn-secondary btn-sm" href={`${API_BASE}/admin/export/${s.id}`} download><Download />Download CSV</a></div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminPage() {
  useDocumentTitle("Admin console");
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) ?? "overview";
  return (
    <>
      <div className="page-head"><div><h1>Admin console</h1><p>Service-owner view: outcome indicators, approvals, moderation, audit history and exports.</p></div></div>
      <Tabs value={tab} onChange={t => setParams({ tab: t })} tabs={[
        { value: "overview", label: <span className="row" style={{ gap: 6 }}><Activity size={15} />Outcomes</span> },
        { value: "people", label: <span className="row" style={{ gap: 6 }}><Users size={15} />People</span> },
        { value: "briefs", label: <span className="row" style={{ gap: 6 }}><Briefcase size={15} />Brief approvals</span> },
        { value: "audit", label: <span className="row" style={{ gap: 6 }}><ClipboardList size={15} />Audit log</span> },
        { value: "exports", label: <span className="row" style={{ gap: 6 }}><Download size={15} />Exports</span> },
      ]} />
      {tab === "overview" && <Overview />}
      {tab === "people" && <People />}
      {tab === "briefs" && <BriefQueue />}
      {tab === "audit" && <AuditLog />}
      {tab === "exports" && <Exports />}
    </>
  );
}
