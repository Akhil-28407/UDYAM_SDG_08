import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BadgeCheck, Check, ExternalLink, Inbox, UserCheck, X } from "lucide-react";
import { useToast, useUser } from "@/components/providers";
import { Avatar, Badge, Banner, Button, EmptyState, ErrorState, Field, Modal, PageHead, SkeletonCards, StatusBadge, Tabs } from "@/components/ui";
import { get, post } from "@/lib/api";
import { applicationStatus, formatDate, relativeTime } from "@/lib/format";
import { useAsync, useDocumentTitle } from "@/lib/hooks";
import type { ApplicationItem, WorkSummary } from "@/lib/types";
import { ProjectCard } from "./dashboard";

export default function ReviewsPage() {
  const user = useUser();
  const canDecide = user.role === "reviewer" || user.role === "admin";
  useDocumentTitle(canDecide ? "Review queue" : "Applications");
  const { notify, error: toastError } = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as "applications" | "submissions" | "decided") ?? "applications";

  const apps = useAsync(() => get<ApplicationItem[]>(`/applications/queue?status=${tab === "decided" ? "all" : "pending"}`), [tab]);
  const subs = useAsync(() => (canDecide ? get<WorkSummary[]>("/work-items?status=in_review") : Promise.resolve([])), []);

  const [deciding, setDeciding] = useState<{ app: ApplicationItem; decision: "accept" | "decline" } | null>(null);
  const [placement, setPlacement] = useState("auto");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide() {
    if (!deciding) return;
    setBusy(true);
    try {
      await post(`/applications/${deciding.app.id}/decision`, {
        decision: deciding.decision,
        note: note || undefined,
        ...(deciding.decision === "accept" && placement === "new" ? { newTeam: true } : {}),
        ...(deciding.decision === "accept" && placement !== "auto" && placement !== "new" ? { workItemId: placement } : {}),
      });
      notify("success", deciding.decision === "accept" ? `${deciding.app.student.name} assigned to a team` : "Application declined", "The student has been emailed.");
      setDeciding(null);
      apps.reload();
    } catch (err) { toastError(err); } finally { setBusy(false); }
  }

  const list = (apps.data ?? []).filter(a => (tab === "decided" ? a.status !== "pending" : a.status === "pending"));

  return (
    <>
      <PageHead title={canDecide ? "Review queue" : "Applications to your briefs"} description={canDecide ? "Decide applications to form teams, then review submitted deliverables against the agreed criteria." : "Your assigned reviewer decides each application. You can follow along here."} />
      <Tabs value={tab} onChange={t => setParams({ tab: t })} tabs={[
        { value: "applications", label: "Applications", count: tab !== "decided" ? list.length : undefined },
        ...(canDecide ? [{ value: "submissions" as const, label: "Submissions to review", count: subs.data?.length }] : []),
        { value: "decided", label: "Decided" },
      ]} />

      {tab === "submissions" ? (
        subs.error ? <ErrorState error={subs.error} onRetry={subs.reload} /> : subs.loading ? <SkeletonCards count={2} /> : subs.data?.length ? (
          <div className="grid grid-auto stagger">{subs.data.map(p => <ProjectCard key={p.id} p={p} />)}</div>
        ) : <div className="card"><EmptyState icon={<BadgeCheck />} title="No submissions waiting" description="When a team submits its deliverable, it appears here with an email to you." /></div>
      ) : apps.error ? <ErrorState error={apps.error} onRetry={apps.reload} /> : apps.loading ? <SkeletonCards count={3} /> : list.length ? (
        <div className="stack stagger">
          {list.map(a => (
            <article key={a.id} className="card card-pad">
              <div className="row-between wrap" style={{ alignItems: "flex-start" }}>
                <div className="row" style={{ alignItems: "flex-start", gap: 14, flex: 1, minWidth: 260 }}>
                  <Avatar name={a.student.name} size="lg" />
                  <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
                    <div><strong style={{ fontSize: 16 }}>{a.student.name}</strong>{a.student.headline && <span className="small muted"> · {a.student.headline}</span>}</div>
                    <div className="small">Applied to <Link to={`/briefs/${a.brief?.id}`} className="strong">{a.brief?.title}</Link> <span className="muted">· {relativeTime(a.createdAt)}</span></div>
                    <p className="prose small" style={{ background: "var(--ink-50)", padding: "10px 12px", borderRadius: 10 }}>{a.motivation}</p>
                    <div className="row wrap" style={{ gap: 8 }}>
                      {(a.student.skills ?? []).map(s => <span key={s} className="tag">{s}</span>)}
                      {a.sampleUrl && <a className="row small" style={{ gap: 4 }} href={a.sampleUrl} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} />Sample work</a>}
                      {a.consentToShare && <Badge tone="success" icon={<Check />}>Consent to share</Badge>}
                    </div>
                    {a.teams && a.teams.length > 0 && <div className="tiny muted">Existing teams: {a.teams.map(t => `${t.teamCode} (${t.members}/${a.brief?.teamSize})`).join(" · ")}</div>}
                    {a.decisionNote && <p className="tiny muted">Note: {a.decisionNote}</p>}
                  </div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  {a.status !== "pending" ? <><StatusBadge map={applicationStatus} value={a.status} />{a.decidedAt && <span className="tiny muted">{formatDate(a.decidedAt)}</span>}{a.workItemId && <Link to={`/projects/${a.workItemId}`} className="small strong">Team →</Link>}</> : canDecide ? (
                    <>
                      <Button variant="secondary" size="sm" icon={<X />} onClick={() => { setDeciding({ app: a, decision: "decline" }); setNote(""); }}>Decline</Button>
                      <Button size="sm" icon={<UserCheck />} onClick={() => { setDeciding({ app: a, decision: "accept" }); setNote(""); setPlacement("auto"); }}>Accept & assign</Button>
                    </>
                  ) : <StatusBadge map={applicationStatus} value={a.status} />}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card"><EmptyState icon={<Inbox />} title={tab === "decided" ? "No decisions yet" : "No applications waiting"} description={tab === "decided" ? "Accepted and declined applications appear here." : "New applications to your briefs will appear here, and you'll get a notification."} /></div>
      )}

      <Modal open={!!deciding} onClose={() => setDeciding(null)}
        title={deciding?.decision === "accept" ? `Accept ${deciding?.app.student.name}?` : `Decline ${deciding?.app.student.name}?`}
        description={deciding?.app.brief?.title}
        footer={<><Button variant="secondary" onClick={() => setDeciding(null)}>Cancel</Button><Button variant={deciding?.decision === "accept" ? "primary" : "danger"} loading={busy} onClick={decide}>{deciding?.decision === "accept" ? "Accept & assign" : "Decline application"}</Button></>}>
        {deciding?.decision === "accept" && (
          <Field label="Team placement" htmlFor="placement" hint={`Max ${deciding.app.brief?.teamSize} per team. A team workspace with the brief's milestones and criteria is created automatically.`}>
            <select id="placement" className="select" value={placement} onChange={e => setPlacement(e.target.value)}>
              <option value="auto">Automatic — join an open team or start one</option>
              {(deciding.app.teams ?? []).filter(t => t.status === "in_progress" || t.status === "changes_requested").map(t => <option key={t.id} value={t.id} disabled={t.members >= (deciding.app.brief?.teamSize ?? 99)}>Join {t.teamCode} ({t.members}/{deciding.app.brief?.teamSize})</option>)}
              <option value="new">Start a new team</option>
            </select>
          </Field>
        )}
        <Field label={deciding?.decision === "accept" ? "Welcome note" : "Note to the student"} htmlFor="note" optional hint="Included in the email to the student.">
          <textarea id="note" className="textarea" rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder={deciding?.decision === "decline" ? "Kind, specific feedback helps students grow." : "Anything the team should know to get started."} />
        </Field>
        {deciding?.decision === "decline" && <Banner tone="info">Declining never affects a student's other applications.</Banner>}
      </Modal>
    </>
  );
}
