import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, Mail, Save, ShieldCheck } from "lucide-react";
import { fieldErrors, useAuth, useToast, useUser } from "@/components/providers";
import { Avatar, Badge, Button, Card, Field, PageHead, TagInput } from "@/components/ui";
import { patch } from "@/lib/api";
import { formatDate, roleLabel } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";
import type { User } from "@/lib/types";

export default function SettingsPage() {
  useDocumentTitle("Settings");
  const user = useUser();
  const { setUser, logout } = useAuth();
  const { notify, error: toastError } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: user.name, organization: user.organization ?? "", headline: user.headline ?? "", skills: user.skills ?? [], locale: user.locale ?? "en" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErrors({});
    try {
      const res = await patch<{ user: User }>("/auth/profile", form);
      setUser(res.user);
      notify("success", "Profile saved");
    } catch (err) { setErrors(fieldErrors(err)); toastError(err); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHead title="Profile & settings" description="This is what reviewers and clients see next to your applications and work." />
      <div className="split">
        <form className="card" onSubmit={save} noValidate>
          <div className="card-head"><div><h2>Profile</h2><p>Keep it short and honest.</p></div></div>
          <div className="card-body form-grid">
            <Field label="Full name" htmlFor="sn" required error={errors.name}><input id="sn" className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} aria-invalid={!!errors.name} /></Field>
            <Field label="Organisation" htmlFor="so" optional><input id="so" className="input" value={form.organization} onChange={e => setForm({ ...form, organization: e.target.value })} /></Field>
            <Field className="span-2" label="Headline" htmlFor="sh" optional hint="One line about what you do or care about."><input id="sh" className="input" value={form.headline} maxLength={280} onChange={e => setForm({ ...form, headline: e.target.value })} /></Field>
            {user.role === "student" && <Field className="span-2" label="Skills" optional hint="Shown to reviewers on your applications. Press Enter after each."><TagInput value={form.skills} onChange={skills => setForm({ ...form, skills })} placeholder="e.g. React, Figma, Python" /></Field>}
            <Field label="Language preference" htmlFor="sl" hint="Telugu interface support is planned after content review.">
              <select id="sl" className="select" value={form.locale} onChange={e => setForm({ ...form, locale: e.target.value })}><option value="en">English</option><option value="te">తెలుగు (Telugu) — preview</option></select>
            </Field>
          </div>
          <div className="card-foot form-actions"><Button type="submit" icon={<Save />} loading={busy}>Save changes</Button></div>
        </form>
        <aside className="stack">
          <div className="card card-pad stack" style={{ justifyItems: "center", textAlign: "center" }}>
            <Avatar name={form.name} size="xl" />
            <div><strong style={{ fontSize: 17 }}>{form.name}</strong><div className="small muted">{form.headline || roleLabel[user.role]}</div></div>
            <div className="row"><Badge tone="brand">{roleLabel[user.role]}</Badge><Badge tone={user.status === "active" ? "success" : "warning"} dot>{user.status}</Badge></div>
          </div>
          <Card title="Sign-in & security">
            <div className="stack-sm small">
              <span className="row" style={{ gap: 8 }}><Mail size={16} />{user.email}</span>
              <span className="row muted" style={{ gap: 8 }}><ShieldCheck size={16} />Passwordless — a one-time code is emailed each sign-in.</span>
              <span className="muted">Member since {formatDate(user.createdAt)}</span>
              <Button variant="secondary" icon={<LogOut />} onClick={async () => { await logout(); navigate("/login"); }} style={{ marginTop: 8 }}>Sign out</Button>
            </div>
          </Card>
          <Card title="Your data">
            <p className="small muted">UDYAM stores only what's needed to run your projects. To export or delete your data, contact the platform administrator — requests follow the university's retention policy.</p>
          </Card>
        </aside>
      </div>
    </>
  );
}
