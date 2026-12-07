import { FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Ban, BadgeCheck, Calendar, CalendarClock, CheckCircle2, Clock, Eye, FileText, Flag, Lock, Pencil, Send, ShieldCheck, Trash2, UserCheck, Users, Wallet } from "lucide-react";
import { fieldErrors, useToast, useUser } from "@/components/providers";
import { Avatar, Badge, Banner, Button, ButtonLink, Card, Checkbox, ConfirmDialog, ErrorState, Field, Modal, OrgLogo, PageHead, Progress, Skeleton, StatusBadge } from "@/components/ui";
import { del, get, post } from "@/lib/api";
import { applicationStatus, briefStatus, commitmentLabel, dueLabel, formatDate, workStatus } from "@/lib/format";
import { useAsync, useDocumentTitle } from "@/lib/hooks";
import type { BriefDetail } from "@/lib/types";

export default function BriefDetailPage() {
  const { id = "" } = useParams();
  const user = useUser();
  const { notify, error: toastError } = useToast();
  const navigate = useNavigate();
  const { data: b, setData, error, loading, reload } = useAsync(() => get<BriefDetail>(`/briefs/${id}`), [id]);
  useDocumentTitle(b?.title ?? "Brief");

  const [applyOpen, setApplyOpen] = useState(false);
  const [motivation, setMotivation] = useState("");
  const [sampleUrl, setSampleUrl] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string>("");
  const [moderateOpen, setModerateOpen] = useState(false);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<"close" | "delete" | null>(null);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !b) return <div className="stack"><Skeleton height={34} width="60%" /><Skeleton height={18} width="40%" /><div className="split"><Skeleton height={420} radius={16} /><Skeleton height={300} radius={16} /></div></div>;

  async function action(key: string, fn: () => Promise<BriefDetail | void>, success: string) {
    setBusy(key);
    try {
      const res = await fn();
      if (res) setData(res);
      notify("success", success);
      return true;
    } catch (err) {
      toastError(err);
      setErrors(fieldErrors(err));
      return false;
    } finally { setBusy(""); }
  }

  async function apply(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setBusy("apply");
    try {
      await post(`/briefs/${id}/applications`, { motivation, sampleUrl: sampleUrl || undefined, consentToShare: consent });
      notify("success", "Application sent", "The assigned reviewer will review it and you'll be notified by email.");
      setApplyOpen(false);
      reload();
    } catch (err) {
      setErrors(fieldErrors(err));
      if (!Object.keys(fieldErrors(err)).length) toastError(err);
    } finally { setBusy(""); }
  }

  const perms = b.permissions;
  const isStaffView = !!b.teams;
  const mine = b.myApplication;

  return (
    <>
      <PageHead
        back={{ to: "/briefs", label: "All briefs" }}
        title={b.title}
        description={<span className="row wrap" style={{ gap: 10 }}><OrgLogo name={b.organization} /><span className="strong" style={{ color: "var(--ink-800)" }}>{b.organization}</span><span className="mono">{b.clientCode}</span><StatusBadge map={briefStatus} value={b.status} />{b.version > 1 && <Badge tone="info">v{b.version}</Badge>}</span>}
        actions={<>
          {perms.canEdit && <ButtonLink to={`/briefs/${b.id}/edit`} variant="secondary" icon={<Pencil />}>Edit</ButtonLink>}
          {perms.canSubmit && <Button icon={<Send />} loading={busy === "submit"} onClick={() => action("submit", () => post<BriefDetail>(`/briefs/${id}/submit`), "Submitted for approval")}>Submit for approval</Button>}
          {perms.canModerate && <Button icon={<ShieldCheck />} onClick={() => setModerateOpen(true)}>Moderate</Button>}
          {perms.canClose && <Button variant="secondary" icon={<Ban />} onClick={() => setConfirm("close")}>Close brief</Button>}
          {b.status === "draft" && perms.canEdit && <Button variant="danger-soft" className="btn-icon" aria-label="Delete draft" onClick={() => setConfirm("delete")}><Trash2 /></Button>}
        </>}
      />

      <div className="stack" style={{ marginBottom: 18 }}>
        {b.status === "changes_requested" && b.moderationNote && <Banner tone="warning" title="Changes requested by the administrator">{b.moderationNote}</Banner>}
        {b.status === "submitted" && <Banner tone="info" title="Awaiting administrator approval">Students can't see this brief until it's approved.</Banner>}
        {b.status === "draft" && perms.canSubmit && <Banner tone="brand" title="This brief is a draft">Check every section, then submit it for approval. {!b.reviewer && "You still need to assign a reviewer."}</Banner>}
        {b.stale && <Banner tone="warning" title="Delivery date has passed">This brief may be out of date. Contact the client partner before relying on it.</Banner>}
        {b.confidentiality !== "public" && <Banner tone="info" title={b.confidentiality === "confidential" ? "Confidential brief" : "Internal brief"}>{b.confidentiality === "confidential" ? "Work from this brief can't be published in public portfolios." : "The client name is hidden from public listings."}</Banner>}
      </div>

      <div className="split">
        <div className="stack">
          <Card title="The problem"><p className="prose">{b.problem}</p></Card>
          <div className="grid grid-2">
            <Card title="Scope"><p className="prose">{b.scope}</p></Card>
            <Card title="Deliverable & handover"><p className="prose">{b.deliverable}</p></Card>
          </div>
          <Card title="Acceptance criteria" description="The reviewer accepts the work only when every criterion is met.">
            <ul className="check-list">{b.acceptanceCriteria.map(c => <li key={c}><CheckCircle2 />{c}</li>)}</ul>
          </Card>
          <Card title="Milestone plan" description="Each team gets these milestones. Completing one requires an evidence link.">
            <div className="timeline">
              {b.milestoneTemplate.map((m, i) => (
                <div className="tl-item" key={i}>
                  <span className="tl-dot"><span className="tiny strong">{i + 1}</span></span>
                  <div className="tl-body row-between"><strong className="small">{m.title}</strong><span className="tiny muted row" style={{ gap: 6 }}><Calendar size={14} />{formatDate(m.dueDate)}</span></div>
                </div>
              ))}
            </div>
          </Card>
          {isStaffView && (
            <Card title={`Teams (${b.teams!.length})`} description={`${b.applicationCount ?? 0} application${b.applicationCount === 1 ? "" : "s"} received in total.`} actions={<ButtonLink to="/reviews" variant="secondary" size="sm">Applications</ButtonLink>}>
              {b.teams!.length ? (
                <div className="stack-sm">
                  {b.teams!.map(t => (
                    <Link key={t.id} to={`/projects/${t.id}`} className="next-step">
                      <span className="ns-icon"><Users /></span>
                      <span style={{ flex: 1 }}><strong className="mono">{t.teamCode}</strong><small>{t.members.map(m => m.name).join(", ")}</small></span>
                      <span style={{ width: 120 }} className="hide-sm"><Progress value={t.progress} /></span>
                      <StatusBadge map={workStatus} value={t.status} />
                    </Link>
                  ))}
                </div>
              ) : <p className="muted small">No teams yet. Accepting an application creates the first team workspace.</p>}
            </Card>
          )}
        </div>

        <aside className="stack sticky">
          {user.role === "student" && (
            <div className="card card-pad stack" style={{ borderColor: "var(--brand-200)", background: "linear-gradient(180deg, var(--brand-50), var(--surface) 70%)" }}>
              {mine ? (
                <>
                  <div className="row-between"><strong>Your application</strong><StatusBadge map={applicationStatus} value={mine.status} /></div>
                  <p className="small muted">Sent {formatDate(mine.createdAt)}.{mine.status === "pending" && " The reviewer will decide soon — you'll get an email."}</p>
                  {mine.decisionNote && <p className="small quote">{mine.decisionNote}</p>}
                  {mine.workItemId && <ButtonLink to={`/projects/${mine.workItemId}`} icon={<ArrowRight />}>Open team workspace</ButtonLink>}
                  {mine.status === "pending" && <Button variant="ghost" size="sm" loading={busy === "withdraw"} onClick={() => action("withdraw", async () => { await post(`/applications/${mine.id}/withdraw`); reload(); }, "Application withdrawn")}>Withdraw application</Button>}
                </>
              ) : perms.canApply ? (
                <>
                  <strong style={{ fontSize: 16 }}>Interested in this brief?</strong>
                  <p className="small muted">Applications close {dueLabel(b.applyBy).toLowerCase()} ({formatDate(b.applyBy)}).</p>
                  <Button size="lg" block icon={<Send />} onClick={() => setApplyOpen(true)}>Apply to this brief</Button>
                </>
              ) : (
                <p className="small muted"><Lock size={14} style={{ display: "inline", verticalAlign: "-2px" }} /> Applications are closed for this brief.</p>
              )}
            </div>
          )}
          <Card title="At a glance">
            <dl className="kv" style={{ margin: 0 }}>
              <div><dt><Wallet />Commitment</dt><dd>{commitmentLabel[b.commitment]}</dd></div>
              <div><dt><Clock />Effort</dt><dd>{b.effortHours} hours</dd></div>
              <div><dt><Users />Team size</dt><dd>Up to {b.teamSize}</dd></div>
              <div><dt><CalendarClock />Apply by</dt><dd>{formatDate(b.applyBy)}</dd></div>
              <div><dt><Flag />Delivery</dt><dd>{formatDate(b.dueDate)}</dd></div>
              <div><dt><Eye />Visibility</dt><dd style={{ textTransform: "capitalize" }}>{b.confidentiality}</dd></div>
            </dl>
            <hr className="divider" />
            <div className="section-title">Skills</div>
            <div className="tags">{b.skills.map(s => <span className="tag" key={s}>{s}</span>)}</div>
          </Card>
          <Card title="People">
            <div className="stack-sm">
              {b.reviewer ? <div className="row"><Avatar name={b.reviewer.name} /><div><strong className="small">{b.reviewer.name}</strong><div className="tiny muted row" style={{ gap: 4 }}><UserCheck size={12} />Reviewer · {b.reviewer.organization}</div></div></div> : <Banner tone="warning">No reviewer assigned yet.</Banner>}
              {b.owner && <div className="row"><Avatar name={b.owner.name} /><div><strong className="small">{b.owner.name}</strong><div className="tiny muted row" style={{ gap: 4 }}><FileText size={12} />Client partner · {b.owner.organization}</div></div></div>}
            </div>
          </Card>
        </aside>
      </div>

      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title="Apply to this brief" description={b.title}
        footer={<><Button variant="secondary" onClick={() => setApplyOpen(false)}>Cancel</Button><Button type="submit" form="apply-form" loading={busy === "apply"} icon={<Send />}>Send application</Button></>}>
        <form id="apply-form" className="stack" onSubmit={apply} noValidate>
          <Field label="How would you approach this brief?" htmlFor="motivation" required error={errors.motivation} hint={`${motivation.trim().length}/40 characters minimum · mention relevant skills or past work`}>
            <textarea id="motivation" className="textarea" rows={6} value={motivation} onChange={e => setMotivation(e.target.value)} aria-invalid={!!errors.motivation} placeholder="e.g. I'd start by interviewing the operations lead, then build a phone-first prototype…" />
          </Field>
          <Field label="Link to relevant work" htmlFor="sample" optional error={errors.sampleUrl} hint="GitHub, Behance, a document — anything that shows the skill.">
            <input id="sample" className="input" type="url" value={sampleUrl} onChange={e => setSampleUrl(e.target.value)} placeholder="https://" aria-invalid={!!errors.sampleUrl} />
          </Field>
          <Checkbox checked={consent} onChange={setConsent} label={<>I agree that my name, profile and this response can be shared with <strong>{b.organization}</strong> and the assigned reviewer for this brief.</>} />
          {errors.consentToShare && <span className="field-error">{errors.consentToShare}</span>}
          <Banner tone="info">Applying doesn't guarantee selection or payment. The reviewer forms teams based on fit and capacity.</Banner>
        </form>
      </Modal>

      <Modal open={moderateOpen} onClose={() => setModerateOpen(false)} title="Moderate brief" description="Check the request is genuine, scoped and has fair terms before students see it."
        footer={<>
          <Button variant="secondary" loading={busy === "changes"} onClick={async () => { if (await action("changes", () => post<BriefDetail>(`/briefs/${id}/moderate`, { decision: "request_changes", note }), "Changes requested")) setModerateOpen(false); }}>Request changes</Button>
          <Button variant="success" icon={<BadgeCheck />} loading={busy === "approve"} onClick={async () => { if (await action("approve", () => post<BriefDetail>(`/briefs/${id}/moderate`, { decision: "approve", note: note || undefined }), "Brief published")) setModerateOpen(false); }}>Approve & publish</Button>
        </>}>
        <ul className="check-list small">
          <li><CheckCircle2 />Real client need, not a made-up task; doesn't displace paid professional work</li>
          <li><CheckCircle2 />Clear scope, deliverable and measurable acceptance criteria</li>
          <li><CheckCircle2 />IP, confidentiality and attribution agreed with the client</li>
          <li><CheckCircle2 />Dates and effort are realistic for students</li>
        </ul>
        <Field label="Note to the client partner" htmlFor="note" hint="Required when requesting changes." error={errors.note}>
          <textarea id="note" className="textarea" rows={3} value={note} onChange={e => setNote(e.target.value)} />
        </Field>
      </Modal>

      <ConfirmDialog open={confirm === "close"} onClose={() => setConfirm(null)} title="Close this brief?" description="It will stop accepting applications and pending applications will be declined. Existing teams keep working." confirmLabel="Close brief" loading={busy === "close"}
        onConfirm={async () => { if (await action("close", () => post<BriefDetail>(`/briefs/${id}/close`), "Brief closed")) setConfirm(null); }} />
      <ConfirmDialog open={confirm === "delete"} onClose={() => setConfirm(null)} title="Delete this draft?" description="This permanently removes the draft. This can't be undone." confirmLabel="Delete draft" tone="danger" loading={busy === "delete"}
        onConfirm={async () => { if (await action("delete", () => del(`/briefs/${id}`), "Draft deleted")) navigate("/briefs?tab=manage"); }} />
    </>
  );
}
