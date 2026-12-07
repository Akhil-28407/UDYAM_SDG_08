import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertOctagon, BadgeCheck, CalendarPlus, Check, CheckCircle2, CircleDot, ExternalLink, FileText, Flag, HelpCircle, Hourglass, Link2, MessageSquarePlus, RotateCcw, Send, Sparkles, Users, Zap } from "lucide-react";
import { fieldErrors, useToast } from "@/components/providers";
import { Avatar, Badge, Banner, Button, ButtonLink, Card, Checkbox, ErrorState, Field, ProgressRing, Skeleton, StarRating, StatusBadge } from "@/components/ui";
import { get, patch, post } from "@/lib/api";
import { addDays, dueLabel, daysUntil, formatDate, milestoneState, relativeTime, workStatus } from "@/lib/format";
import { useAsync, useDocumentTitle } from "@/lib/hooks";
import type { MilestoneState, WorkDetail } from "@/lib/types";

function Stepper({ status }: { status: WorkDetail["status"] }) {
  const steps = ["Team formed", "Building", "In review", "Accepted"];
  const current = status === "accepted" ? 4 : status === "in_review" ? 2 : 1;
  return (
    <div className="card card-pad" style={{ padding: "16px 22px" }}>
      <div className="stepper" aria-label="Project stage">
        {steps.map((s, i) => (
          <div key={s} className={`step ${i < current ? "done" : i === current ? "current" : ""}`}>
            <span className="bullet">{i < current ? <Check /> : i + 1}</span>
            <span className="step-label">{s}{i === 1 && status === "changes_requested" ? " · changes requested" : ""}</span>
            {i < steps.length - 1 && <span className="line" />}
          </div>
        ))}
      </div>
    </div>
  );
}

function MilestoneRow({ m, editable, onSave, busy }: { m: WorkDetail["milestoneList"][number]; editable: boolean; busy: boolean; onSave: (body: { state?: MilestoneState; evidenceUrl?: string | null }) => Promise<Record<string, string>> }) {
  const [evidence, setEvidence] = useState(m.evidenceUrl ?? "");
  const [err, setErr] = useState("");
  useEffect(() => setEvidence(m.evidenceUrl ?? ""), [m.evidenceUrl]);
  const done = m.state === "completed";
  const overdue = !done && (daysUntil(m.dueDate) ?? 0) < 0;

  async function setState(state: MilestoneState) {
    setErr("");
    const body: { state: MilestoneState; evidenceUrl?: string | null } = { state };
    if (evidence !== (m.evidenceUrl ?? "")) body.evidenceUrl = evidence || null;
    const errors = await onSave(body);
    setErr(errors.evidenceUrl ?? "");
  }

  return (
    <div className={`tl-item ${done ? "done" : m.state === "in_progress" ? "active" : ""}`}>
      <span className="tl-dot">{done ? <Check /> : m.state === "in_progress" ? <CircleDot /> : <span className="tiny strong">{m.position + 1}</span>}</span>
      <div className="tl-body stack-sm">
        <div className="row-between wrap">
          <strong>{m.title}</strong>
          <span className="row" style={{ gap: 8 }}>
            <span className={`tiny ${overdue ? "" : "muted"}`} style={overdue ? { color: "var(--danger-600)", fontWeight: 600 } : undefined}>{done ? `Done ${formatDate(m.completedAt)}` : `${formatDate(m.dueDate)} · ${dueLabel(m.dueDate)}`}</span>
            <StatusBadge map={milestoneState} value={m.state} />
          </span>
        </div>
        {m.evidenceUrl && !editable && <a className="row small" href={m.evidenceUrl} target="_blank" rel="noreferrer noopener" style={{ gap: 6 }}><Link2 size={14} />Evidence <ExternalLink size={12} /></a>}
        {editable && (
          <div className="stack-sm">
            <div className="row wrap" style={{ gap: 8 }}>
              <div className="input-icon" style={{ flex: 1, minWidth: 200 }}><Link2 /><input className="input" type="url" placeholder="Evidence link — repo, doc, design, demo (https://…)" value={evidence} onChange={e => { setEvidence(e.target.value); setErr(""); }} aria-label={`Evidence for ${m.title}`} aria-invalid={!!err} /></div>
              {evidence !== (m.evidenceUrl ?? "") && <Button size="sm" variant="secondary" loading={busy} onClick={async () => { const e = await onSave({ evidenceUrl: evidence || null }); setErr(e.evidenceUrl ?? ""); }}>Save link</Button>}
            </div>
            {err && <span className="field-error">{err}</span>}
            <div className="segmented" role="group" aria-label={`Status of ${m.title}`}>
              {(["pending", "in_progress", "completed"] as MilestoneState[]).map(s => (
                <button key={s} className={m.state === s ? "active" : ""} disabled={busy} onClick={() => m.state !== s && setState(s)}>{milestoneState[s][0]}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const KIND_ICON = { update: <MessageSquarePlus size={14} />, blocker: <AlertOctagon size={14} />, question: <HelpCircle size={14} />, system: <Zap /> };

export default function ProjectDetailPage() {
  const { id = "" } = useParams();
  const { notify, error: toastError } = useToast();
  const { data: w, setData, error, loading, reload } = useAsync(() => get<WorkDetail>(`/work-items/${id}`), [id]);
  useDocumentTitle(w?.brief.title ?? "Project");

  const [busy, setBusy] = useState("");
  const [deliverable, setDeliverable] = useState("");
  const [handover, setHandover] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [checkIn, setCheckIn] = useState("");
  const [kind, setKind] = useState<"update" | "blocker" | "question">("update");
  const [newMilestone, setNewMilestone] = useState({ title: "", dueDate: addDays(7) });
  const [showAddMilestone, setShowAddMilestone] = useState(false);
  const [review, setReview] = useState<{ criteria: Record<string, boolean>; feedback: string; rating: number }>({ criteria: {}, feedback: "", rating: 0 });

  useEffect(() => {
    if (!w) return;
    setDeliverable(w.deliverableUrl ?? "");
    setHandover(w.handoverNote ?? "");
    setReview(r => ({ ...r, criteria: Object.fromEntries(w.criteriaList.map(c => [c.id, r.criteria[c.id] ?? c.met])) }));
  }, [w]);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !w) return <div className="stack"><Skeleton height={34} width="55%" /><Skeleton height={64} radius={16} /><div className="split"><Skeleton height={520} radius={16} /><Skeleton height={400} radius={16} /></div></div>;

  async function run<T extends WorkDetail>(key: string, fn: () => Promise<T>, success?: string): Promise<Record<string, string>> {
    setBusy(key);
    setErrors({});
    try {
      const res = await fn();
      setData(res);
      if (success) notify("success", success);
      return {};
    } catch (err) {
      const f = fieldErrors(err);
      setErrors(f);
      toastError(err);
      return f;
    } finally { setBusy(""); }
  }

  const editable = w.permissions.canEdit;
  const latest = w.reviews[0];
  const ready = w.readiness;

  async function postCheckIn(e: FormEvent) {
    e.preventDefault();
    if (checkIn.trim().length < 5) { setErrors({ body: "Write a short, useful update (5+ characters)." }); return; }
    const res = await run("checkin", () => post<WorkDetail>(`/work-items/${id}/check-ins`, { body: checkIn, kind }), kind === "blocker" ? "Blocker raised — the team, reviewer and client were notified" : "Check-in posted");
    if (!Object.keys(res).length) { setCheckIn(""); setKind("update"); }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <Link className="back-link" to="/projects">← Projects</Link>
          <h1>{w.brief.title}</h1>
          <p className="row wrap" style={{ gap: 10 }}><span className="mono">{w.teamCode}</span><span>·</span><span>{w.brief.organization}</span><StatusBadge map={workStatus} value={w.status} /></p>
        </div>
        <div className="actions"><ButtonLink to={`/briefs/${w.brief.id}`} variant="secondary" icon={<FileText />}>View brief</ButtonLink></div>
      </header>

      <div className="stack" style={{ marginBottom: 18 }}>
        <Stepper status={w.status} />
        {w.scopeChanged && <Banner tone="warning" title="The brief changed after your team started">Your team committed to version {w.scopeVersion}; the brief is now version {w.brief.version}. Confirm any scope changes with the reviewer.</Banner>}
        {w.status === "changes_requested" && latest && <Banner tone="warning" title={`Changes requested by ${latest.reviewer.name}`}>{latest.feedback}</Banner>}
        {w.status === "in_review" && <Banner tone="info" title="Submitted for review">{w.viewer.reviewer || w.viewer.admin ? "Assess each acceptance criterion below and record your decision." : `${w.brief.reviewer?.name ?? "The reviewer"} is reviewing the deliverable. The workspace is read-only until a decision is made.`}</Banner>}
        {w.status === "accepted" && <Banner tone="success" title="Deliverable accepted 🎉" actions={w.viewer.member ? <ButtonLink to="/portfolio" size="sm" icon={<Sparkles />}>Add to portfolio</ButtonLink> : undefined}>Accepted {formatDate(w.acceptedAt)}. This project is now a verified outcome.</Banner>}
      </div>

      <div className="split">
        <div className="stack">
          <Card title="Milestones" description={editable ? "Move each milestone along and attach an evidence link. A milestone can't be completed without evidence." : `${w.milestones.completed} of ${w.milestones.total} completed`}
            actions={(editable || (w.viewer.reviewer && w.status !== "accepted")) && !showAddMilestone ? <Button size="sm" variant="secondary" icon={<CalendarPlus />} onClick={() => setShowAddMilestone(true)}>Add</Button> : undefined}>
            <div className="timeline">
              {w.milestoneList.map(m => (
                <MilestoneRow key={m.id} m={m} editable={editable} busy={busy === `m-${m.id}`} onSave={body => run(`m-${m.id}`, () => patch<WorkDetail>(`/work-items/${id}/milestones/${m.id}`, body), body.state === "completed" ? "Milestone completed ✓" : undefined)} />
              ))}
            </div>
            {showAddMilestone && (
              <form className="row wrap animate-in" style={{ gap: 8, marginTop: 6 }} onSubmit={async e => { e.preventDefault(); const r = await run("add-m", () => post<WorkDetail>(`/work-items/${id}/milestones`, newMilestone), "Milestone added"); if (!Object.keys(r).length) { setShowAddMilestone(false); setNewMilestone({ title: "", dueDate: addDays(7) }); } }}>
                <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="Milestone name" value={newMilestone.title} onChange={e => setNewMilestone(n => ({ ...n, title: e.target.value }))} aria-label="New milestone name" aria-invalid={!!errors.title} />
                <input className="input" type="date" style={{ width: 170 }} value={newMilestone.dueDate} onChange={e => setNewMilestone(n => ({ ...n, dueDate: e.target.value }))} aria-label="New milestone date" />
                <Button type="submit" size="sm" loading={busy === "add-m"}>Add</Button>
                <Button size="sm" variant="ghost" onClick={() => setShowAddMilestone(false)}>Cancel</Button>
                {errors.title && <span className="field-error" style={{ width: "100%" }}>{errors.title}</span>}
              </form>
            )}
          </Card>

          <Card title="Acceptance criteria" description={editable ? "Self-check each criterion when your team believes it is met. The reviewer verifies them independently." : `${w.criteria.met} of ${w.criteria.total} met`}>
            <div className="criteria">
              {w.criteriaList.map(c => (
                <div key={c.id} className={`criterion ${c.met ? "met" : ""}`}>
                  <Checkbox checked={c.met} disabled={!editable || busy === `c-${c.id}`} onChange={met => void run(`c-${c.id}`, () => patch<WorkDetail>(`/work-items/${id}/criteria/${c.id}`, { met }))} label={<span className="crit-label">{c.label}</span>} />
                </div>
              ))}
            </div>
          </Card>

          {(w.viewer.member || w.deliverableUrl) && (
            <Card title="Final deliverable & handover" description={editable ? "Link the final deliverable and leave handover notes for the client." : undefined}>
              {editable ? (
                <div className="stack">
                  <Field label="Deliverable link" htmlFor="deliv" error={errors.deliverableUrl} hint="Deployed app, repository, shared folder or document.">
                    <div className="input-icon"><Link2 /><input id="deliv" className="input" type="url" placeholder="https://" value={deliverable} onChange={e => setDeliverable(e.target.value)} aria-invalid={!!errors.deliverableUrl} /></div>
                  </Field>
                  <Field label="Handover notes" htmlFor="handover" optional hint="How to run, maintain or use it; known limitations.">
                    <textarea id="handover" className="textarea" rows={3} value={handover} onChange={e => setHandover(e.target.value)} />
                  </Field>
                  <div className="row-between wrap">
                    <div className="row wrap small" style={{ gap: 14 }}>
                      {[["Milestones complete", ready.milestones], ["Criteria self-checked", ready.criteria], ["Deliverable linked", ready.deliverable]].map(([l, ok]) => (
                        <span key={String(l)} className="row" style={{ gap: 6, color: ok ? "var(--success-600)" : "var(--ink-500)" }}>{ok ? <CheckCircle2 size={16} /> : <CircleDot size={16} />}{l}</span>
                      ))}
                    </div>
                    <div className="row" style={{ gap: 8 }}>
                      {(deliverable !== (w.deliverableUrl ?? "") || handover !== (w.handoverNote ?? "")) && <Button variant="secondary" loading={busy === "deliv"} onClick={() => run("deliv", () => patch<WorkDetail>(`/work-items/${id}`, { deliverableUrl: deliverable || null, handoverNote: handover }), "Saved")}>Save</Button>}
                      <Button icon={<Send />} disabled={!w.permissions.canSubmit || deliverable !== (w.deliverableUrl ?? "")} loading={busy === "submit"} onClick={() => run("submit", () => post<WorkDetail>(`/work-items/${id}/submit`), "Submitted for review — your reviewer has been emailed")}>Submit for review</Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="stack-sm">
                  {w.deliverableUrl ? <a className="btn btn-secondary" href={w.deliverableUrl} target="_blank" rel="noreferrer noopener" style={{ justifySelf: "start" }}><ExternalLink />Open deliverable</a> : <p className="muted small">No deliverable linked yet.</p>}
                  {w.handoverNote && <p className="prose small">{w.handoverNote}</p>}
                </div>
              )}
            </Card>
          )}

          {w.permissions.canReview && (
            <section className="card" style={{ borderColor: "var(--accent-400)", boxShadow: "0 0 0 4px var(--accent-50)" }}>
              <div className="card-head"><div><h2>Record your review</h2><p>Verify each criterion yourself. Accepting requires every criterion to be met.</p></div><Badge tone="accent">Reviewer</Badge></div>
              <div className="card-body stack">
                {w.deliverableUrl && <a className="btn btn-secondary" href={w.deliverableUrl} target="_blank" rel="noreferrer noopener" style={{ justifySelf: "start" }}><ExternalLink />Open submitted deliverable</a>}
                <div className="criteria">
                  {w.criteriaList.map(c => (
                    <div key={c.id} className={`criterion ${review.criteria[c.id] ? "met" : ""}`}>
                      <Checkbox checked={!!review.criteria[c.id]} onChange={v => setReview(r => ({ ...r, criteria: { ...r.criteria, [c.id]: v } }))} label={<span><span className="crit-label">{c.label}</span>{c.met && <span className="tiny muted" style={{ display: "block" }}>Team self-checked</span>}</span>} />
                    </div>
                  ))}
                </div>
                {errors.criteria && <span className="field-error">{errors.criteria}</span>}
                <div className="field"><span className="field-label">Overall quality <span className="opt">optional</span></span><StarRating value={review.rating} onChange={rating => setReview(r => ({ ...r, rating }))} /></div>
                <Field label="Feedback for the team" htmlFor="feedback" required error={errors.feedback} hint="Be specific: what works, what must change, and why. This is shown on the student's verified portfolio if accepted.">
                  <textarea id="feedback" className="textarea" rows={5} value={review.feedback} onChange={e => setReview(r => ({ ...r, feedback: e.target.value }))} aria-invalid={!!errors.feedback} />
                </Field>
                <div className="form-actions">
                  <Button variant="secondary" icon={<RotateCcw />} loading={busy === "rev-changes"} onClick={() => run("rev-changes", () => post<WorkDetail>(`/work-items/${id}/reviews`, { decision: "changes_requested", feedback: review.feedback, rating: review.rating || undefined, criteria: Object.entries(review.criteria).map(([cid, met]) => ({ id: cid, met })) }), "Changes requested — the team has been notified")}>Request changes</Button>
                  <Button variant="success" icon={<BadgeCheck />} loading={busy === "rev-accept"} disabled={!w.criteriaList.every(c => review.criteria[c.id])} onClick={() => run("rev-accept", () => post<WorkDetail>(`/work-items/${id}/reviews`, { decision: "accepted", feedback: review.feedback, rating: review.rating || undefined, criteria: Object.entries(review.criteria).map(([cid, met]) => ({ id: cid, met })) }), "Deliverable accepted 🎉")}>Accept deliverable</Button>
                </div>
              </div>
            </section>
          )}

          {w.reviews.length > 0 && (
            <Card title="Review history">
              <div className="stack">
                {w.reviews.map(r => (
                  <article key={r.id} className={`review ${r.decision}`}>
                    <div className="row-between wrap">
                      <div className="row"><Avatar name={r.reviewer.name} size="sm" /><strong className="small">{r.reviewer.name}</strong><span className="tiny muted">{formatDate(r.reviewedAt)}</span></div>
                      <div className="row" style={{ gap: 10 }}>{r.rating ? <StarRating value={r.rating} /> : null}<Badge tone={r.decision === "accepted" ? "success" : "warning"} dot>{r.decision === "accepted" ? "Accepted" : "Changes requested"}</Badge></div>
                    </div>
                    <p className="prose small">{r.feedback}</p>
                    <div className="tags">{r.criteriaAssessment.map(c => <span key={c.id} className={`badge ${c.met ? "badge-success" : "badge-danger"}`}>{c.met ? "✓" : "✗"} {c.label.length > 48 ? `${c.label.slice(0, 48)}…` : c.label}</span>)}</div>
                  </article>
                ))}
              </div>
            </Card>
          )}
        </div>

        <aside className="stack sticky">
          <div className="card card-pad row" style={{ gap: 18 }}>
            <ProgressRing value={w.progress} label="done" />
            <div className="stack-sm small">
              <span className="row" style={{ gap: 6 }}><Flag size={15} />Due {formatDate(w.brief.dueDate)}</span>
              <span className="row muted" style={{ gap: 6 }}><Hourglass size={15} />{dueLabel(w.brief.dueDate)}</span>
              <span className="row muted" style={{ gap: 6 }}><CheckCircle2 size={15} />{w.criteria.met}/{w.criteria.total} criteria</span>
            </div>
          </div>
          <Card title="People">
            <div className="stack-sm">
              <div className="section-title" style={{ marginBottom: 2 }}><Users size={13} style={{ display: "inline", verticalAlign: "-2px" }} /> Team</div>
              {w.members.map(m => <div className="row" key={m.id}><Avatar name={m.name} size="sm" /><span className="small strong">{m.name}</span></div>)}
              <hr className="divider" style={{ margin: "10px 0" }} />
              {w.brief.reviewer && <div className="row"><Avatar name={w.brief.reviewer.name} size="sm" /><span className="small"><strong>{w.brief.reviewer.name}</strong><span className="muted"> · Reviewer</span></span></div>}
              {w.brief.owner && <div className="row"><Avatar name={w.brief.owner.name} size="sm" /><span className="small"><strong>{w.brief.owner.name}</strong><span className="muted"> · Client</span></span></div>}
            </div>
          </Card>
          <Card title="Activity" description="Check-ins, questions and blockers">
            <form className="stack-sm" onSubmit={postCheckIn}>
              <div className="segmented" role="group" aria-label="Type of update" style={{ width: "100%" }}>
                {(["update", "question", "blocker"] as const).map(k => <button type="button" key={k} className={kind === k ? "active" : ""} style={{ flex: 1 }} onClick={() => setKind(k)}>{k === "update" ? "Update" : k === "question" ? "Question" : "Blocker"}</button>)}
              </div>
              <textarea className="textarea" rows={3} placeholder={kind === "blocker" ? "What's blocking the team? The client is notified too." : kind === "question" ? "Ask the reviewer or client…" : "What moved since the last check-in?"} value={checkIn} onChange={e => { setCheckIn(e.target.value); setErrors({}); }} aria-label="Check-in" aria-invalid={!!errors.body} />
              {errors.body && <span className="field-error">{errors.body}</span>}
              <Button type="submit" size="sm" variant={kind === "blocker" ? "danger" : "primary"} loading={busy === "checkin"} icon={<Send />}>Post</Button>
            </form>
            <hr className="divider" />
            <div className="feed">
              {w.checkIns.length ? w.checkIns.map(c => c.kind === "system" ? (
                <div key={c.id} className="feed-item system">{KIND_ICON.system}<span>{c.body} · <span className="tiny">{relativeTime(c.createdAt)}</span></span></div>
              ) : (
                <div key={c.id} className={`feed-item ${c.kind}`}>
                  <Avatar name={c.author.name} size="sm" />
                  <div className="bubble">
                    <div className="meta"><strong>{c.author.name}</strong>{c.kind !== "update" && <span className="row" style={{ gap: 4 }}>{KIND_ICON[c.kind]}{c.kind}</span>}<span>{relativeTime(c.createdAt)}</span></div>
                    <p className="text">{c.body}</p>
                  </div>
                </div>
              )) : <p className="small muted">No activity yet. Post the first check-in to keep everyone aligned.</p>}
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}
