import { FormEvent, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Archive, Bookmark, BookmarkCheck, CalendarClock, CheckCircle2, Compass, ExternalLink, MapPin, Plus, Search, ShieldCheck } from "lucide-react";
import { fieldErrors, useToast, useUser } from "@/components/providers";
import { Badge, Banner, Button, Checkbox, EmptyState, ErrorState, Field, Modal, OrgLogo, PageHead, Pager, SkeletonCards, Tabs, TagInput } from "@/components/ui";
import { del, get, patch, post, qs } from "@/lib/api";
import { addDays, dueLabel, formatDate, opportunityType } from "@/lib/format";
import { useAsync, useDebounced, useDocumentTitle } from "@/lib/hooks";
import type { Opportunity, OpportunityType, Page } from "@/lib/types";

type Tab = "directory" | "saved" | "manage";
const EMPTY = { title: "", organization: "", type: "internship" as OpportunityType, details: "", officialUrl: "", location: "", skills: [] as string[], closesOn: "" };

export default function OpportunitiesPage() {
  const user = useUser();
  useDocumentTitle("Opportunities");
  const { notify, error: toastError } = useToast();
  const [params, setParams] = useSearchParams();
  const staff = user.role !== "student";
  const tab = (params.get("tab") as Tab) ?? "directory";
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q);

  const dir = useAsync(() => (tab === "directory" ? get<Page<Opportunity>>(`/opportunities${qs({ q: search, type, page, limit: 12 })}`) : Promise.resolve(null)), [tab, search, type, page]);
  const saved = useAsync(() => (tab === "saved" ? get<{ status: string; opportunity: Opportunity }[]>("/opportunities/mine") : Promise.resolve(null)), [tab]);
  const manage = useAsync(() => (tab === "manage" ? get<Opportunity[]>("/opportunities/manage?status=all") : Promise.resolve(null)), [tab]);

  const [editing, setEditing] = useState<(typeof EMPTY & { id?: string }) | null>(null);
  const [verifying, setVerifying] = useState<Opportunity | null>(null);
  const [verify, setVerify] = useState({ reviewDue: addDays(60), note: "" });
  const [applying, setApplying] = useState<Opportunity | null>(null);
  const [trackConsent, setTrackConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");

  async function run(key: string, fn: () => Promise<unknown>, msg: string, after?: () => void) {
    setBusy(key); setErrors({});
    try { await fn(); notify("success", msg); after?.(); dir.reload(); saved.reload(); manage.reload(); return true; }
    catch (err) { setErrors(fieldErrors(err)); if (!Object.keys(fieldErrors(err)).length) toastError(err); return false; }
    finally { setBusy(""); }
  }

  async function saveOpportunity(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const { id, ...body } = editing;
    const payload = { ...body, location: body.location || undefined, closesOn: body.closesOn || undefined };
    await run("save", () => (id ? patch(`/opportunities/${id}`, payload) : post("/opportunities", payload)), id ? "Listing updated" : user.role === "partner" ? "Submitted for verification" : "Draft created — verify it to publish", () => setEditing(null));
  }

  const OppCard = ({ o, mode }: { o: Opportunity; mode: "public" | "manage" }) => (
    <article className="card opp-card card-hover">
      <div className="head">
        <OrgLogo name={o.organization} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row-between" style={{ alignItems: "flex-start" }}><h3>{o.title}</h3><Badge tone="info">{opportunityType[o.type]}</Badge></div>
          <div className="small muted">{o.organization}{o.location ? <> · <MapPin size={12} style={{ display: "inline", verticalAlign: "-1px" }} /> {o.location}</> : null}</div>
        </div>
      </div>
      <p className="small" style={{ color: "var(--ink-600)" }}>{o.details}</p>
      {o.skills.length > 0 && <div className="tags">{o.skills.map(s => <span className="tag" key={s}>{s}</span>)}</div>}
      {o.status === "published" ? (
        <div className={`verify-line ${o.stale ? "stale" : ""}`}>{o.stale ? <AlertTriangle /> : <ShieldCheck />}{o.stale ? `Re-verification overdue (due ${formatDate(o.reviewDue)}) — check the source before applying` : `Verified ${formatDate(o.verifiedAt)} by ${o.verifiedBy?.name ?? "reviewer"}`}</div>
      ) : <Badge tone={o.status === "draft" ? "warning" : "neutral"} dot>{o.status === "draft" ? "Awaiting verification" : "Archived"}</Badge>}
      <div className="row-between wrap" style={{ paddingTop: 10, borderTop: "1px dashed var(--border)" }}>
        <span className="tiny muted row" style={{ gap: 6 }}><CalendarClock size={14} />{o.closesOn ? (o.closed ? "Closed" : `Closes ${formatDate(o.closesOn)} · ${dueLabel(o.closesOn)}`) : "Rolling"}</span>
        <div className="row" style={{ gap: 6 }}>
          {mode === "manage" ? (
            <>
              {o.engagement && <span className="tiny muted" title="Counts under 5 are suppressed for privacy">Saved {o.engagement.saved} · Applied {o.engagement.applied}</span>}
              <Button size="sm" variant="ghost" onClick={() => setEditing({ id: o.id, title: o.title, organization: o.organization, type: o.type, details: o.details, officialUrl: o.officialUrl, location: o.location ?? "", skills: o.skills, closesOn: o.closesOn ?? "" })}>Edit</Button>
              {o.canVerify && o.status !== "archived" && <Button size="sm" icon={<ShieldCheck />} onClick={() => { setVerifying(o); setVerify({ reviewDue: addDays(60), note: "" }); setErrors({}); }}>{o.status === "published" ? "Re-verify" : "Verify & publish"}</Button>}
              {o.status !== "archived" && <Button size="sm" variant="ghost" className="btn-icon" aria-label="Archive" loading={busy === `ar-${o.id}`} onClick={() => run(`ar-${o.id}`, () => post(`/opportunities/${o.id}/archive`), "Archived")}><Archive /></Button>}
            </>
          ) : (
            <>
              {user.role === "student" && (o.myInterest === "applied" ? <Badge tone="success" icon={<CheckCircle2 />}>Applied</Badge> : (
                <>
                  <Button size="sm" variant="ghost" icon={o.myInterest === "saved" ? <BookmarkCheck /> : <Bookmark />} loading={busy === `sv-${o.id}`} onClick={() => run(`sv-${o.id}`, () => (o.myInterest === "saved" ? del(`/opportunities/${o.id}/interest`) : post(`/opportunities/${o.id}/interest`, { status: "saved", consentToTrack: false })), o.myInterest === "saved" ? "Removed from saved" : "Saved")}>{o.myInterest === "saved" ? "Saved" : "Save"}</Button>
                  <Button size="sm" variant="secondary" onClick={() => { setApplying(o); setTrackConsent(false); }}>I applied</Button>
                </>
              ))}
              <a className="btn btn-sm" href={o.officialUrl} target="_blank" rel="noreferrer noopener"><ExternalLink />Official source</a>
            </>
          )}
        </div>
      </div>
    </article>
  );

  return (
    <>
      <PageHead title="Verified opportunities" description="Internships, jobs, referrals and training — every listing links to its official source and is checked by a reviewer. Stale listings are flagged automatically." actions={staff && <Button icon={<Plus />} onClick={() => { setEditing({ ...EMPTY }); setErrors({}); }}>{user.role === "partner" ? "Suggest a listing" : "Add listing"}</Button>} />
      <Tabs value={tab} onChange={t => setParams({ tab: t })} tabs={[{ value: "directory", label: "Directory" }, ...(user.role === "student" ? [{ value: "saved" as Tab, label: "Saved & applied" }] : []), ...(staff ? [{ value: "manage" as Tab, label: user.role === "partner" ? "My suggestions" : "Manage & verify" }] : [])]} />

      {tab === "directory" && (
        <>
          <div className="toolbar">
            <div className="input-icon search"><Search /><input className="input" placeholder="Search title, organisation or details" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} aria-label="Search opportunities" /></div>
            <div className="chips">{[["", "All"], ...Object.entries(opportunityType)].map(([v, l]) => <button key={v} className={`chip ${type === v ? "active" : ""}`} onClick={() => { setType(v); setPage(1); }}>{l}</button>)}</div>
          </div>
          {dir.error ? <ErrorState error={dir.error} onRetry={dir.reload} /> : dir.loading && !dir.data ? <SkeletonCards count={4} /> : dir.data?.items.length ? (
            <><div className="grid grid-2 stagger">{dir.data.items.map(o => <OppCard key={o.id} o={o} mode="public" />)}</div><Pager page={dir.data.page} pages={dir.data.pages} onChange={setPage} /></>
          ) : <div className="card"><EmptyState icon={<Compass />} title="No verified listings match" description="Try another filter. New opportunities are published only after a reviewer checks the official source." /></div>}
          <p className="tiny muted" style={{ marginTop: 18 }}>UDYAM lists opportunities for information only and doesn't guarantee selection or employment. Always apply through the official source.</p>
        </>
      )}

      {tab === "saved" && (saved.error ? <ErrorState error={saved.error} onRetry={saved.reload} /> : saved.loading ? <SkeletonCards count={2} /> : saved.data?.length ? (
        <div className="grid grid-2 stagger">{saved.data.map(s => <OppCard key={s.opportunity.id} o={{ ...s.opportunity, myInterest: s.status as "saved" | "applied" }} mode="public" />)}</div>
      ) : <div className="card"><EmptyState icon={<Bookmark />} title="Nothing saved yet" description="Save listings to come back to them, and mark the ones you've applied to." /></div>)}

      {tab === "manage" && (manage.error ? <ErrorState error={manage.error} onRetry={manage.reload} /> : manage.loading ? <SkeletonCards count={3} /> : manage.data?.length ? (
        <div className="stack">
          {manage.data.some(o => o.stale) && <Banner tone="warning" title={`${manage.data.filter(o => o.stale).length} listing(s) need re-verification`}>Check the official source and set the next review date.</Banner>}
          <div className="grid grid-2 stagger">{manage.data.map(o => <OppCard key={o.id} o={o} mode="manage" />)}</div>
        </div>
      ) : <div className="card"><EmptyState icon={<Compass />} title="No listings yet" description="Add an opportunity with a link to its official source. Someone other than the author verifies it before it's published." /></div>)}

      <Modal open={!!editing} onClose={() => setEditing(null)} size="lg" title={editing?.id ? "Edit listing" : "New opportunity"} description={user.role === "partner" ? "A reviewer verifies the official source before it's published." : "Saved as a draft until verified."}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" form="opp-form" loading={busy === "save"}>Save</Button></>}>
        {editing && (
          <form id="opp-form" className="form-grid" onSubmit={saveOpportunity} noValidate>
            <Field className="span-2" label="Title" htmlFor="ot" required error={errors.title}><input id="ot" className="input" value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} aria-invalid={!!errors.title} /></Field>
            <Field label="Organisation" htmlFor="oo" required error={errors.organization}><input id="oo" className="input" value={editing.organization} onChange={e => setEditing({ ...editing, organization: e.target.value })} aria-invalid={!!errors.organization} /></Field>
            <Field label="Type" htmlFor="oty" required><select id="oty" className="select" value={editing.type} onChange={e => setEditing({ ...editing, type: e.target.value as OpportunityType })}>{Object.entries(opportunityType).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field className="span-2" label="Details" htmlFor="od" required error={errors.details} hint="Who it suits, what's involved, any eligibility."><textarea id="od" className="textarea" value={editing.details} onChange={e => setEditing({ ...editing, details: e.target.value })} aria-invalid={!!errors.details} /></Field>
            <Field className="span-2" label="Official source link" htmlFor="ou" required error={errors.officialUrl}><input id="ou" className="input" type="url" placeholder="https://" value={editing.officialUrl} onChange={e => setEditing({ ...editing, officialUrl: e.target.value })} aria-invalid={!!errors.officialUrl} /></Field>
            <Field label="Location" htmlFor="ol" optional><input id="ol" className="input" value={editing.location} onChange={e => setEditing({ ...editing, location: e.target.value })} placeholder="City · Remote / Hybrid" /></Field>
            <Field label="Closes on" htmlFor="oc" optional error={errors.closesOn}><input id="oc" className="input" type="date" value={editing.closesOn} onChange={e => setEditing({ ...editing, closesOn: e.target.value })} /></Field>
            <Field className="span-2" label="Skills" optional><TagInput value={editing.skills} onChange={skills => setEditing({ ...editing, skills })} placeholder="Add a skill" /></Field>
          </form>
        )}
      </Modal>

      <Modal open={!!verifying} onClose={() => setVerifying(null)} title="Verify listing" description={verifying?.title}
        footer={<><Button variant="secondary" onClick={() => setVerifying(null)}>Cancel</Button><Button icon={<ShieldCheck />} loading={busy === "verify"} onClick={() => verifying && run("verify", () => post(`/opportunities/${verifying.id}/verify`, verify), "Verified & published", () => setVerifying(null))}>Verify & publish</Button></>}>
        {verifying && <a className="btn btn-secondary" style={{ justifySelf: "start" }} href={verifying.officialUrl} target="_blank" rel="noreferrer noopener"><ExternalLink />Open official source</a>}
        <Field label="How did you verify it?" htmlFor="vn" required error={errors.note} hint="e.g. “Checked the official careers page and confirmed with HR by email.”"><textarea id="vn" className="textarea" rows={3} value={verify.note} onChange={e => setVerify(v => ({ ...v, note: e.target.value }))} aria-invalid={!!errors.note} /></Field>
        <Field label="Re-verify by" htmlFor="vd" required error={errors.reviewDue} hint="After this date the listing shows a stale warning."><input id="vd" className="input" type="date" value={verify.reviewDue} onChange={e => setVerify(v => ({ ...v, reviewDue: e.target.value }))} /></Field>
      </Modal>

      <Modal open={!!applying} onClose={() => setApplying(null)} title="Mark as applied" description={applying?.title}
        footer={<><Button variant="secondary" onClick={() => setApplying(null)}>Cancel</Button><Button disabled={!trackConsent} loading={busy === "applied"} onClick={() => applying && run("applied", () => post(`/opportunities/${applying.id}/interest`, { status: "applied", consentToTrack: true }), "Marked as applied", () => setApplying(null))}>Confirm</Button></>}>
        <p className="small muted">This helps the service owner understand whether verified listings lead to real applications. Only aggregate counts are reported, and groups smaller than five are hidden.</p>
        <Checkbox checked={trackConsent} onChange={setTrackConsent} label="I consent to UDYAM recording that I applied to this opportunity." />
      </Modal>
    </>
  );
}
