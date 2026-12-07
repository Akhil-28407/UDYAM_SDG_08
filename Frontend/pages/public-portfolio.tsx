import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BadgeCheck, Building2, CalendarCheck, CheckCircle2, ExternalLink, Search, SearchX, Share2, Users } from "lucide-react";
import { Brand } from "@/components/shell";
import { useAuth, useToast } from "@/components/providers";
import { Avatar, Badge, Button, ButtonLink, EmptyState, ErrorState, Pager, Skeleton, SkeletonCards, StarRating } from "@/components/ui";
import { get, qs } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useAsync, useDebounced, useDocumentTitle } from "@/lib/hooks";
import type { Page, PortfolioEntry } from "@/lib/types";
import { CaseCard } from "./portfolio";

function PublicNav() {
  const { user } = useAuth();
  return (
    <header className="pub-nav scrolled">
      <Brand />
      <nav><Link to="/">Home</Link><Link to="/showcase">Showcase</Link></nav>
      <div className="right">{user ? <ButtonLink to="/dashboard" size="sm">Dashboard</ButtonLink> : <ButtonLink to="/login" size="sm">Sign in</ButtonLink>}</div>
    </header>
  );
}

export function ShowcasePage() {
  useDocumentTitle("Showcase");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q);
  const { data, error, loading, reload } = useAsync(() => get<Page<PortfolioEntry>>(`/portfolio/public${qs({ q: search, page, limit: 12 })}`), [search, page]);
  return (
    <div className="public" style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <PublicNav />
      <section className="section" style={{ paddingTop: 48 }}>
        <div className="section-head animate-in">
          <div className="eyebrow">Showcase</div>
          <h2>Reviewer-verified student work</h2>
          <p>Every case study below was accepted by a named reviewer against agreed criteria and published with the student's consent.</p>
        </div>
        <div className="toolbar" style={{ justifyContent: "center" }}>
          <div className="input-icon search"><Search /><input className="input" placeholder="Search by skill, title or student" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} aria-label="Search showcase" /></div>
        </div>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <SkeletonCards count={6} /> : data?.items.length ? (
          <>
            <div className="grid grid-auto stagger">{data.items.map(item => <Link key={item.id} to={`/p/${item.slug}`} style={{ color: "inherit" }}><CaseCard item={item} /></Link>)}</div>
            <Pager page={data.page} pages={data.pages} onChange={setPage} />
          </>
        ) : <div className="card"><EmptyState icon={<SearchX />} title={search ? "No matching case studies" : "No public case studies yet"} description="Accepted student work appears here once students choose to publish it." /></div>}
      </section>
    </div>
  );
}

export default function PublicCasePage() {
  const { slug = "" } = useParams();
  const { notify } = useToast();
  const { data: c, error, loading } = useAsync(() => get<PortfolioEntry>(`/portfolio/public/${slug}`), [slug]);
  useDocumentTitle(c ? `${c.title} — ${c.owner.name}` : "Case study");

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <PublicNav />
      <div className="public-case">
        <Link to="/showcase" className="back-link"><ArrowLeft />Showcase</Link>
        {error ? <ErrorState error={error} /> : loading || !c ? <Skeleton height={480} radius={24} /> : (
          <div className="stack animate-in" style={{ gap: 22 }}>
            <article className="hero-card">
              <div className="hero-top">
                <span className="verified-badge"><BadgeCheck />Verified outcome · accepted {formatDate(c.verification?.reviewedAt)}</span>
                <h1>{c.title}</h1>
                <p className="row wrap" style={{ gap: 14 }}><span className="row" style={{ gap: 6 }}><Building2 size={16} />{c.project.organization}</span><span className="row" style={{ gap: 6 }}><Users size={16} />Team of {c.project.teamSize}</span><span className="row" style={{ gap: 6 }}><CalendarCheck size={16} />{formatDate(c.project.acceptedAt)}</span></p>
              </div>
              <div className="card-body stack" style={{ padding: 30 }}>
                <div className="row-between wrap">
                  <div className="row"><Avatar name={c.owner.name} size="lg" /><div><strong style={{ fontSize: 17 }}>{c.owner.name}</strong>{c.owner.headline && <div className="small muted">{c.owner.headline}</div>}</div></div>
                  <div className="row" style={{ gap: 8 }}>
                    {c.sanitizedUrl && <a className="btn btn-secondary" href={c.sanitizedUrl} target="_blank" rel="noreferrer noopener"><ExternalLink />View work</a>}
                    <Button variant="secondary" icon={<Share2 />} onClick={() => { void navigator.clipboard?.writeText(window.location.href); notify("success", "Link copied"); }}>Share</Button>
                  </div>
                </div>
                <div><div className="section-title">Outcome</div><p className="prose" style={{ fontSize: 16 }}>{c.summary}</p></div>
                {c.contribution && <div><div className="section-title">Contribution</div><p className="prose">{c.contribution}</p></div>}
                <div className="tags">{c.skills.map(s => <span key={s} className="tag">{s}</span>)}</div>
              </div>
            </article>

            {c.verification && (
              <section className="card card-pad stack">
                <div className="row-between wrap">
                  <div className="row"><span className="stat-icon success" style={{ width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center", background: "var(--success-50)", color: "var(--success-600)" }}><BadgeCheck size={20} /></span><div><strong>Reviewer verification</strong><div className="small muted">{c.verification.reviewer?.name}{c.verification.reviewer?.organization ? ` · ${c.verification.reviewer.organization}` : ""}</div></div></div>
                  {c.verification.rating ? <StarRating value={c.verification.rating} /> : null}
                </div>
                <blockquote className="quote" style={{ margin: 0 }}>{c.verification.feedback}</blockquote>
                <div>
                  <div className="section-title">Acceptance criteria verified</div>
                  <ul className="check-list">{c.verification.criteria.map(cr => <li key={cr.id}><CheckCircle2 />{cr.label}</li>)}</ul>
                </div>
                <p className="tiny muted">UDYAM records the reviewer's decision at the time of acceptance. This page does not guarantee employment or certify skills beyond the reviewed work.</p>
              </section>
            )}
            <div className="row" style={{ justifyContent: "center" }}><Badge tone="brand">Published with the student's consent</Badge></div>
          </div>
        )}
      </div>
    </div>
  );
}
