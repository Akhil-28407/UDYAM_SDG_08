import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarClock, Clock, FilePlus2, Layers, Search, SearchX, Users } from "lucide-react";
import { useUser } from "@/components/providers";
import { Badge, ButtonLink, EmptyState, ErrorState, OrgLogo, PageHead, Pager, SkeletonCards, StatusBadge, Tabs } from "@/components/ui";
import { get, qs } from "@/lib/api";
import { briefStatus, commitmentLabel, dueLabel, formatDate } from "@/lib/format";
import { useAsync, useDebounced, useDocumentTitle } from "@/lib/hooks";
import type { Brief, Page } from "@/lib/types";

export function BriefCard({ b, manage }: { b: Brief; manage?: boolean }) {
  const pending = b.applicationCounts?.pending ?? 0;
  return (
    <Link to={`/briefs/${b.id}`} className="card card-hover brief-card">
      <div className="row-between">
        <div className="org"><OrgLogo name={b.organization} /><span>{b.organization}</span></div>
        {manage ? <StatusBadge map={briefStatus} value={b.status} /> : b.stale ? <Badge tone="warning" icon={<AlertTriangle />}>Past due</Badge> : <Badge tone={b.commitment === "paid" ? "success" : b.commitment === "stipend" ? "info" : "neutral"}>{commitmentLabel[b.commitment]}</Badge>}
      </div>
      <h3>{b.title}</h3>
      <p className="desc">{b.problem}</p>
      <div className="tags">{b.skills.slice(0, 4).map(s => <span className="tag" key={s}>{s}</span>)}{b.skills.length > 4 && <span className="tag">+{b.skills.length - 4}</span>}</div>
      <div className="brief-meta">
        <span><Clock />{b.effortHours}h</span>
        <span><Users />Team of {b.teamSize}</span>
        {manage ? <span><Layers />{pending} pending application{pending === 1 ? "" : "s"}</span> : <span><CalendarClock />{b.applicationsOpen ? `Apply · ${dueLabel(b.applyBy)}` : `Due ${formatDate(b.dueDate)}`}</span>}
      </div>
    </Link>
  );
}

const COMMITMENTS = [["", "All"], ["paid", "Paid"], ["stipend", "Stipend"], ["volunteer", "Volunteer"]] as const;

export default function BriefsPage() {
  const user = useUser();
  useDocumentTitle("Client briefs");
  const [params, setParams] = useSearchParams();
  const staff = user.role !== "student";
  const tab = (params.get("tab") as "catalogue" | "manage") ?? (user.role === "partner" ? "manage" : "catalogue");
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const urlQuery = params.get("q");
  useEffect(() => { if (urlQuery !== null) setQ(urlQuery); }, [urlQuery]);
  const [commitment, setCommitment] = useState("");
  const [status, setStatus] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [page, setPage] = useState(1);
  const search = useDebounced(q);

  const { data, error, loading, reload } = useAsync(
    () => tab === "manage"
      ? get<Page<Brief>>(`/briefs/manage${qs({ q: search, status, page, limit: 12 })}`)
      : get<Page<Brief>>(`/briefs${qs({ q: search, commitment, availability: showClosed ? "all" : "open", page, limit: 12 })}`),
    [tab, search, commitment, status, showClosed, page],
  );

  const setTab = (t: string) => { setParams({ tab: t }); setPage(1); };

  return (
    <>
      <PageHead
        title="Client briefs"
        description={tab === "manage" ? "Briefs you own or review. Drafts go to an administrator for approval before students can see them." : "Verified requests from campus departments, local enterprises and community clients. Every brief has a named reviewer and clear acceptance criteria."}
        actions={(user.role === "partner" || user.role === "admin") && <ButtonLink to="/briefs/new" icon={<FilePlus2 />}>New brief</ButtonLink>}
      />
      {staff && <Tabs value={tab} onChange={setTab} tabs={[{ value: "manage", label: user.role === "partner" ? "My briefs" : user.role === "reviewer" ? "Assigned to me" : "All briefs (manage)" }, { value: "catalogue", label: "Public catalogue" }]} />}

      <div className="toolbar">
        <div className="input-icon search"><Search /><input className="input" placeholder="Search by title, problem or organisation" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} aria-label="Search briefs" /></div>
        {tab === "catalogue" ? (
          <>
            <div className="chips" role="group" aria-label="Commitment">
              {COMMITMENTS.map(([v, l]) => <button key={v} className={`chip ${commitment === v ? "active" : ""}`} onClick={() => { setCommitment(v); setPage(1); }}>{l}</button>)}
            </div>
            <label className="checkbox small"><input type="checkbox" checked={showClosed} onChange={e => { setShowClosed(e.target.checked); setPage(1); }} />Include closed applications</label>
          </>
        ) : (
          <select className="select" style={{ width: 220 }} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
            <option value="">All statuses</option>
            {Object.entries(briefStatus).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}
          </select>
        )}
      </div>

      {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <SkeletonCards count={6} /> : data && data.items.length ? (
        <>
          <p className="small muted" style={{ marginBottom: 12 }}>{data.total} brief{data.total === 1 ? "" : "s"}</p>
          <div className="grid grid-auto stagger" style={{ opacity: loading ? .6 : 1, transition: "opacity .2s" }}>{data.items.map(b => <BriefCard key={b.id} b={b} manage={tab === "manage"} />)}</div>
          <Pager page={data.page} pages={data.pages} onChange={setPage} />
        </>
      ) : (
        <div className="card">
          <EmptyState
            icon={<SearchX />}
            title={search || commitment || status ? "No briefs match your filters" : tab === "manage" ? "No briefs yet" : "No open briefs right now"}
            description={search || commitment || status ? "Try a different search or clear the filters." : tab === "manage" ? (user.role === "partner" ? "Post your first real request — describe the problem, what done looks like, and pick a reviewer." : "Briefs assigned to you will appear here.") : "New client briefs are verified by the administrator before they're listed. Check back soon or explore verified opportunities."}
            action={tab === "manage" && user.role === "partner" ? <ButtonLink to="/briefs/new" icon={<FilePlus2 />}>Post a brief</ButtonLink> : tab === "catalogue" ? <ButtonLink to="/opportunities" variant="secondary">Explore opportunities</ButtonLink> : undefined}
          />
        </div>
      )}
    </>
  );
}
