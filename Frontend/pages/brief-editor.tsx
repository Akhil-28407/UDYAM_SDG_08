import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CalendarPlus, Save, Send, Trash2 } from "lucide-react";
import { fieldErrors, useToast, useUser } from "@/components/providers";
import { Banner, Button, ErrorState, Field, ListEditor, PageHead, Skeleton, TagInput } from "@/components/ui";
import { get, patch, post } from "@/lib/api";
import { addDays } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";
import type { BriefDetail, Commitment, Confidentiality } from "@/lib/types";

interface Form {
  title: string; organization: string; clientCode: string; problem: string; scope: string; deliverable: string;
  skills: string[]; acceptanceCriteria: string[]; milestoneTemplate: { title: string; dueDate: string }[];
  commitment: Commitment; effortHours: number; teamSize: number; dueDate: string; applyBy: string; confidentiality: Confidentiality; reviewerId: string;
}

const SKILLS = ["React", "Node.js", "Python", "SQL", "Figma", "UX research", "Data analysis", "Power BI", "Accessibility", "Content design", "Telugu", "Branding", "Flutter", "Excel"];

export default function BriefEditorPage() {
  const { id } = useParams();
  const editing = !!id;
  const user = useUser();
  const navigate = useNavigate();
  const { notify, error: toastError } = useToast();
  useDocumentTitle(editing ? "Edit brief" : "New brief");

  const [form, setForm] = useState<Form>({
    title: "", organization: user.organization ?? "", clientCode: "", problem: "", scope: "", deliverable: "",
    skills: [], acceptanceCriteria: [""], milestoneTemplate: [{ title: "", dueDate: addDays(14) }],
    commitment: "stipend", effortHours: 30, teamSize: 3, dueDate: addDays(45), applyBy: addDays(14), confidentiality: "public", reviewerId: "",
  });
  const [reviewers, setReviewers] = useState<{ id: string; name: string; organization: string | null; headline: string | null }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(editing);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saving, setSaving] = useState<"" | "draft" | "submit">("");

  useEffect(() => {
    get<typeof reviewers>("/users/reviewers").then(setReviewers).catch(() => undefined);
    if (!id) return;
    get<BriefDetail>(`/briefs/${id}`).then(b => {
      setForm({
        title: b.title, organization: b.organization, clientCode: b.clientCode, problem: b.problem, scope: b.scope, deliverable: b.deliverable,
        skills: b.skills, acceptanceCriteria: b.acceptanceCriteria.length ? b.acceptanceCriteria : [""], milestoneTemplate: b.milestoneTemplate.length ? b.milestoneTemplate : [{ title: "", dueDate: addDays(14) }],
        commitment: b.commitment, effortHours: b.effortHours, teamSize: b.teamSize, dueDate: b.dueDate, applyBy: b.applyBy, confidentiality: b.confidentiality, reviewerId: b.reviewer?.id ?? "",
      });
    }).catch(setLoadError).finally(() => setLoading(false));
  }, [id]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => { setForm(f => ({ ...f, [key]: value })); setErrors(e => ({ ...e, [key]: "" })); };

  async function save(e: FormEvent | null, mode: "draft" | "submit") {
    e?.preventDefault();
    setErrors({});
    setSaving(mode);
    const body = {
      ...form,
      acceptanceCriteria: form.acceptanceCriteria.map(s => s.trim()).filter(Boolean),
      milestoneTemplate: form.milestoneTemplate.filter(m => m.title.trim()),
      reviewerId: form.reviewerId || undefined,
      clientCode: form.clientCode.trim().toUpperCase(),
    };
    try {
      const saved = editing ? await patch<BriefDetail>(`/briefs/${id}`, body) : await post<BriefDetail>("/briefs", body);
      if (mode === "submit") await post(`/briefs/${saved.id}/submit`);
      notify("success", mode === "submit" ? "Submitted for approval" : "Draft saved", mode === "submit" ? "An administrator will review it before it's published." : undefined);
      navigate(`/briefs/${saved.id}`);
    } catch (err) {
      const f = fieldErrors(err);
      setErrors(f);
      if (Object.keys(f).length) {
        notify("error", "Please check the highlighted fields");
        window.setTimeout(() => document.querySelector("[aria-invalid='true'], .field-error")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
      } else toastError(err);
    } finally { setSaving(""); }
  }

  if (loadError) return <ErrorState error={loadError as never} />;
  if (loading) return <div className="stack"><Skeleton height={30} width="40%" /><Skeleton height={500} radius={16} /></div>;

  const milestoneErr = Object.entries(errors).find(([k]) => k.startsWith("milestoneTemplate"))?.[1];

  return (
    <>
      <PageHead back={{ to: editing ? `/briefs/${id}` : "/briefs?tab=manage", label: editing ? "Back to brief" : "My briefs" }} title={editing ? "Edit brief" : "Post a client brief"} description="Describe a real need clearly. An administrator checks every brief before students can see it." />
      <form className="card card-pad" onSubmit={e => save(e, "draft")} noValidate>
        <div className="form-section">
          <div><h3>The request</h3><p>What problem should students solve, and for whom?</p></div>
          <div className="form-grid">
            <Field className="span-2" label="Brief title" htmlFor="title" required error={errors.title} hint="Specific and outcome-focused, e.g. “Inventory tracker for a handloom cooperative”.">
              <input id="title" className="input" value={form.title} onChange={e => set("title", e.target.value)} aria-invalid={!!errors.title} maxLength={255} />
            </Field>
            <Field label="Client organisation" htmlFor="org" required error={errors.organization}>
              <input id="org" className="input" value={form.organization} onChange={e => set("organization", e.target.value)} aria-invalid={!!errors.organization} />
            </Field>
            <Field label="Client code" htmlFor="code" required error={errors.clientCode} hint="Short pseudonymous code used in team names and exports, e.g. MHC-01.">
              <input id="code" className="input mono" value={form.clientCode} onChange={e => set("clientCode", e.target.value.toUpperCase())} aria-invalid={!!errors.clientCode} maxLength={20} />
            </Field>
            <Field className="span-2" label="Problem" htmlFor="problem" required error={errors.problem} hint="What happens today, who it affects, and why it matters.">
              <textarea id="problem" className="textarea" rows={4} value={form.problem} onChange={e => set("problem", e.target.value)} aria-invalid={!!errors.problem} />
            </Field>
            <Field label="Scope" htmlFor="scope" required error={errors.scope} hint="What's in — and explicitly out — of scope.">
              <textarea id="scope" className="textarea" value={form.scope} onChange={e => set("scope", e.target.value)} aria-invalid={!!errors.scope} />
            </Field>
            <Field label="Deliverable & handover" htmlFor="deliv" required error={errors.deliverable} hint="Exactly what the client receives at the end.">
              <textarea id="deliv" className="textarea" value={form.deliverable} onChange={e => set("deliverable", e.target.value)} aria-invalid={!!errors.deliverable} />
            </Field>
            <Field className="span-2" label="Skills needed" required error={errors.skills} hint="Press Enter after each skill.">
              <TagInput value={form.skills} onChange={v => set("skills", v)} placeholder="e.g. React, UX research" invalid={!!errors.skills} suggestions={SKILLS} />
            </Field>
          </div>
        </div>

        <div className="form-section">
          <div><h3>What “done” means</h3><p>Measurable acceptance criteria and dated milestones. Teams must attach evidence to complete each milestone.</p></div>
          <div className="stack">
            <Field label="Acceptance criteria" required error={errors.acceptanceCriteria}>
              <ListEditor items={form.acceptanceCriteria} onChange={v => set("acceptanceCriteria", v)} placeholder="e.g. Stock can be recorded on a phone in under 30 seconds" addLabel="Add criterion" />
            </Field>
            <Field label="Milestones" required error={errors.milestoneTemplate ?? milestoneErr}>
              <div className="list-editor">
                {form.milestoneTemplate.map((m, i) => (
                  <div className="item" key={i}>
                    <span className="handle">{i + 1}</span>
                    <input className="input" placeholder="Milestone name" value={m.title} aria-label={`Milestone ${i + 1} name`} onChange={e => set("milestoneTemplate", form.milestoneTemplate.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                    <input className="input" type="date" style={{ maxWidth: 170 }} value={m.dueDate} aria-label={`Milestone ${i + 1} date`} onChange={e => set("milestoneTemplate", form.milestoneTemplate.map((x, j) => (j === i ? { ...x, dueDate: e.target.value } : x)))} />
                    <Button variant="ghost" className="btn-icon" aria-label="Remove milestone" disabled={form.milestoneTemplate.length <= 1} onClick={() => set("milestoneTemplate", form.milestoneTemplate.filter((_, j) => j !== i))}><Trash2 /></Button>
                  </div>
                ))}
                {form.milestoneTemplate.length < 12 && <div><Button variant="ghost" size="sm" icon={<CalendarPlus />} onClick={() => set("milestoneTemplate", [...form.milestoneTemplate, { title: "", dueDate: form.milestoneTemplate.at(-1)?.dueDate ?? addDays(14) }])}>Add milestone</Button></div>}
              </div>
            </Field>
          </div>
        </div>

        <div className="form-section">
          <div><h3>Terms & timing</h3><p>Be fair and realistic. Avoid unpaid work that would normally be a paid professional job.</p></div>
          <div className="form-grid">
            <Field label="Commitment" htmlFor="commitment" required>
              <select id="commitment" className="select" value={form.commitment} onChange={e => set("commitment", e.target.value as Commitment)}>
                <option value="paid">Paid</option><option value="stipend">Stipend</option><option value="volunteer">Volunteer / community</option>
              </select>
            </Field>
            <Field label="Estimated effort (hours per student)" htmlFor="effort" required error={errors.effortHours}>
              <input id="effort" className="input" type="number" min={1} max={400} value={form.effortHours} onChange={e => set("effortHours", Number(e.target.value))} aria-invalid={!!errors.effortHours} />
            </Field>
            <Field label="Applications close" htmlFor="applyBy" required error={errors.applyBy}>
              <input id="applyBy" className="input" type="date" value={form.applyBy} onChange={e => set("applyBy", e.target.value)} aria-invalid={!!errors.applyBy} />
            </Field>
            <Field label="Delivery date" htmlFor="due" required error={errors.dueDate}>
              <input id="due" className="input" type="date" value={form.dueDate} onChange={e => set("dueDate", e.target.value)} aria-invalid={!!errors.dueDate} />
            </Field>
            <Field label="Max team size" htmlFor="team" required error={errors.teamSize}>
              <input id="team" className="input" type="number" min={1} max={8} value={form.teamSize} onChange={e => set("teamSize", Number(e.target.value))} />
            </Field>
            <Field label="Visibility" htmlFor="conf" required hint={form.confidentiality === "confidential" ? "Work can't be published in public portfolios." : form.confidentiality === "internal" ? "Client name hidden from public listings." : "Visible in the public catalogue."}>
              <select id="conf" className="select" value={form.confidentiality} onChange={e => set("confidentiality", e.target.value as Confidentiality)}>
                <option value="public">Public</option><option value="internal">Internal (hide client name)</option><option value="confidential">Confidential (no public portfolio)</option>
              </select>
            </Field>
          </div>
        </div>

        <div className="form-section">
          <div><h3>Reviewer</h3><p>The approved reviewer decides applications, forms teams and signs off the deliverable.</p></div>
          <div className="stack">
            <Field label="Assigned reviewer" htmlFor="reviewer" required error={errors.reviewerId} hint="Only reviewers approved by the administrator are listed.">
              <select id="reviewer" className="select" value={form.reviewerId} onChange={e => set("reviewerId", e.target.value)} aria-invalid={!!errors.reviewerId}>
                <option value="">Choose a reviewer…</option>
                {reviewers.map(r => <option key={r.id} value={r.id}>{r.name}{r.organization ? ` — ${r.organization}` : ""}</option>)}
              </select>
            </Field>
            {!reviewers.length && <Banner tone="warning">No approved reviewers yet. You can save a draft and assign one later.</Banner>}
          </div>
        </div>

        <div className="form-actions" style={{ paddingTop: 22 }}>
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button variant="secondary" type="submit" icon={<Save />} loading={saving === "draft"} disabled={!!saving}>Save draft</Button>
          {user.role === "partner" && <Button icon={<Send />} loading={saving === "submit"} disabled={!!saving} onClick={() => save(null, "submit")}>Save & submit for approval</Button>}
        </div>
      </form>
    </>
  );
}
