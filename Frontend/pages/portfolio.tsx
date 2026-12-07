import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Copy, ExternalLink, EyeOff, Globe, GalleryVerticalEnd, Lock, Pencil, Plus, ShieldCheck, Sparkles, Star, Trash2 } from "lucide-react";
import { fieldErrors, useToast } from "@/components/providers";
import { Badge, Banner, Button, ButtonLink, Card, Checkbox, ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHead, SkeletonCards, TagInput } from "@/components/ui";
import { del, get, patch, post } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useAsync, useDocumentTitle } from "@/lib/hooks";
import type { PortfolioEntry, PortfolioMine } from "@/lib/types";

interface Draft { id?: string; workItemId: string; title: string; summary: string; contribution: string; sanitizedUrl: string; skills: string[] }

export function CaseCard({ item, children }: { item: PortfolioEntry; children?: React.ReactNode }) {
  return (
    <article className="card case-card card-hover">
      <div className="case-cover">
        <span className="verified"><span className="verified-badge"><BadgeCheck />Verified by {item.verification?.reviewer?.name ?? "reviewer"}</span></span>
      </div>
      <div className="case-body">
        <div className="row-between">
          <span className="tiny muted strong">{item.project.organization}</span>
          {item.publicStatus === "public" ? <Badge tone="success" icon={<Globe />}>Public</Badge> : <Badge icon={<Lock />}>Private</Badge>}
        </div>
        <h3>{item.title}</h3>
        <p className="small muted" style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{item.summary}</p>
        <div className="tags">{item.skills.slice(0, 4).map(s => <span key={s} className="tag">{s}</span>)}</div>
        <div className="row-between tiny muted"><span>Accepted {formatDate(item.project.acceptedAt)}</span>{item.verification?.rating ? <span className="row" style={{ gap: 4 }}><Star size={13} fill="#d9ad55" color="#d9ad55" />{item.verification.rating}/5</span> : null}</div>
        {children}
      </div>
    </article>
  );
}

export default function PortfolioPage() {
  useDocumentTitle("My portfolio");
  const { notify, error: toastError } = useToast();
  const { data, error, loading, reload } = useAsync(() => get<PortfolioMine>("/portfolio/mine"), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [publishing, setPublishing] = useState<PortfolioEntry | null>(null);
  const [consent, setConsent] = useState(false);
  const [deleting, setDeleting] = useState<PortfolioEntry | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy("save"); setErrors({});
    const body = { title: draft.title, summary: draft.summary, contribution: draft.contribution, sanitizedUrl: draft.sanitizedUrl || null, skills: draft.skills };
    try {
      if (draft.id) await patch(`/portfolio/${draft.id}`, body);
      else await post("/portfolio", { ...body, workItemId: draft.workItemId });
      notify("success", draft.id ? "Case study updated" : "Case study created", draft.id ? undefined : "It's private until you choose to publish it.");
      setDraft(null);
      reload();
    } catch (err) { setErrors(fieldErrors(err)); if (!Object.keys(fieldErrors(err)).length) toastError(err); } finally { setBusy(""); }
  }

  async function publish() {
    if (!publishing || !data) return;
    setBusy("publish");
    try {
      await post(`/portfolio/${publishing.id}/publish`, { consent, consentVersion: data.consentVersion });
      notify("success", "Published to your public portfolio", "Share the link with recruiters and mentors.");
      setPublishing(null);
      reload();
    } catch (err) { toastError(err); } finally { setBusy(""); }
  }

  async function act(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    try { await fn(); notify("success", msg); reload(); } catch (err) { toastError(err); } finally { setBusy(""); }
  }

  const copyLink = (slug: string) => { void navigator.clipboard?.writeText(`${window.location.origin}/p/${slug}`); notify("success", "Link copied"); };

  if (error) return <ErrorState error={error} onRetry={reload} />;

  return (
    <>
      <PageHead title="My portfolio" description="Every case study here is backed by a reviewer's acceptance decision. Items stay private until you give publication consent." actions={<ButtonLink to="/showcase" variant="secondary" icon={<Globe />}>Public showcase</ButtonLink>} />

      {loading && !data ? <SkeletonCards count={3} /> : data && (
        <div className="stack" style={{ gap: 26 }}>
          {data.eligible.length > 0 && (
            <Card title={<span className="row"><Sparkles size={18} color="#a87a22" />Ready to showcase</span>} description="These projects were accepted by a reviewer. Turn each into a case study.">
              <div className="grid grid-2">
                {data.eligible.map(e => (
                  <div key={e.id} className="next-step" style={{ cursor: "default" }}>
                    <span className="ns-icon" style={{ background: "var(--success-50)", color: "var(--success-600)" }}><BadgeCheck /></span>
                    <span style={{ flex: 1, minWidth: 0 }}><strong>{e.briefTitle}</strong><small>{e.organization} · accepted {formatDate(e.acceptedAt)}{e.confidential ? " · confidential" : ""}</small></span>
                    <Button size="sm" icon={<Plus />} onClick={() => { setErrors({}); setDraft({ workItemId: e.id, title: e.briefTitle, summary: "", contribution: "", sanitizedUrl: "", skills: e.skills }); }}>Create</Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {data.items.length ? (
            <div className="grid grid-auto stagger">
              {data.items.map(item => (
                <CaseCard key={item.id} item={item}>
                  <div className="row wrap" style={{ gap: 6, paddingTop: 8, borderTop: "1px dashed var(--border)" }}>
                    {item.publicStatus === "public" ? (
                      <>
                        <Link className="btn btn-sm btn-secondary" to={`/p/${item.slug}`}><ExternalLink />View</Link>
                        <Button size="sm" variant="secondary" icon={<Copy />} onClick={() => copyLink(item.slug)}>Copy link</Button>
                        <Button size="sm" variant="ghost" icon={<EyeOff />} loading={busy === `un-${item.id}`} onClick={() => act(`un-${item.id}`, () => post(`/portfolio/${item.id}/unpublish`), "Made private")}>Unpublish</Button>
                      </>
                    ) : (
                      <Button size="sm" icon={<Globe />} onClick={() => { setPublishing(item); setConsent(false); }}>Publish…</Button>
                    )}
                    <Button size="sm" variant="ghost" className="btn-icon" aria-label="Edit" onClick={() => { setErrors({}); setDraft({ id: item.id, workItemId: item.project.id, title: item.title, summary: item.summary, contribution: item.contribution ?? "", sanitizedUrl: item.sanitizedUrl ?? "", skills: item.skills }); }}><Pencil /></Button>
                    <Button size="sm" variant="ghost" className="btn-icon" aria-label="Delete" onClick={() => setDeleting(item)}><Trash2 /></Button>
                  </div>
                </CaseCard>
              ))}
            </div>
          ) : !data.eligible.length && (
            <div className="card">
              <EmptyState icon={<GalleryVerticalEnd />} title="Your portfolio starts with accepted work" description="UDYAM never invents experience. Once a reviewer accepts your team's deliverable, you can turn it into a verified case study here." action={<ButtonLink to="/briefs">Find a brief</ButtonLink>} />
            </div>
          )}
        </div>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} size="lg" title={draft?.id ? "Edit case study" : "Create case study"} description="Write for someone who has never seen the project. Don't include confidential client data or other people's contact details."
        footer={<><Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button><Button type="submit" form="case-form" loading={busy === "save"}>{draft?.id ? "Save changes" : "Create (private)"}</Button></>}>
        {draft && (
          <form id="case-form" className="form-grid" onSubmit={save} noValidate>
            <Field className="span-2" label="Title" htmlFor="ct" required error={errors.title}><input id="ct" className="input" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} aria-invalid={!!errors.title} /></Field>
            <Field className="span-2" label="Outcome summary" htmlFor="cs" required error={errors.summary} hint="The problem, what you built, and the result for the client.">
              <textarea id="cs" className="textarea" rows={4} value={draft.summary} onChange={e => setDraft({ ...draft, summary: e.target.value })} aria-invalid={!!errors.summary} />
            </Field>
            <Field className="span-2" label="Your contribution" htmlFor="cc" optional hint="Be honest about your role within the team.">
              <textarea id="cc" className="textarea" rows={3} value={draft.contribution} onChange={e => setDraft({ ...draft, contribution: e.target.value })} />
            </Field>
            <Field label="Public link" htmlFor="cu" optional error={errors.sanitizedUrl} hint="A sanitised demo, repo or write-up safe to share publicly."><input id="cu" className="input" type="url" placeholder="https://" value={draft.sanitizedUrl} onChange={e => setDraft({ ...draft, sanitizedUrl: e.target.value })} aria-invalid={!!errors.sanitizedUrl} /></Field>
            <Field label="Skills demonstrated" optional><TagInput value={draft.skills} onChange={skills => setDraft({ ...draft, skills })} placeholder="Add a skill" /></Field>
          </form>
        )}
      </Modal>

      <Modal open={!!publishing} onClose={() => setPublishing(null)} title="Publish to your public portfolio" description={publishing?.title}
        footer={<><Button variant="secondary" onClick={() => setPublishing(null)}>Cancel</Button><Button icon={<Globe />} disabled={!consent} loading={busy === "publish"} onClick={publish}>Publish</Button></>}>
        <Banner tone="brand" title="What becomes public">Your name and headline, the title, summary, contribution, skills and public link — plus the reviewer's name, decision date, rating and feedback. Your email and the private deliverable link stay hidden.</Banner>
        <div className="small muted stack-sm">
          <span className="row" style={{ gap: 8 }}><ShieldCheck size={16} />Confidential briefs can never be published.</span>
          <span className="row" style={{ gap: 8 }}><EyeOff size={16} />You can unpublish at any time.</span>
        </div>
        <Checkbox checked={consent} onChange={setConsent} label={<>I consent to publishing this case study publicly under consent version <span className="mono">{data?.consentVersion}</span>, and confirm it contains no confidential client data.</>} />
      </Modal>

      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} tone="danger" title="Delete this case study?" description="The case study is removed from your portfolio. The accepted project and review stay on record, so you can recreate it later." confirmLabel="Delete" loading={busy === "del"}
        onConfirm={async () => { if (deleting) { await act("del", () => del(`/portfolio/${deleting.id}`), "Case study deleted"); setDeleting(null); } }} />
    </>
  );
}
