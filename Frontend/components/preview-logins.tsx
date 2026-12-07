import { useEffect, useState } from "react";
import { ArrowUpRight, FlaskConical } from "lucide-react";
import { Avatar } from "@/components/ui";
import { ApiError, get, post } from "@/lib/api";
import { roleLabel } from "@/lib/format";
import type { Role, User } from "@/lib/types";

type PreviewAccount = { email: string; name: string; role: Role | null; status: string; organization: string | null; headline: string | null };
type PreviewInfo = { enabled: boolean; domain?: string; accounts: PreviewAccount[] };

const GROUPS: { role: Role; hint: string }[] = [
  { role: "admin", hint: "Moderation, approvals, outcomes, exports" },
  { role: "partner", hint: "Post briefs and follow delivery" },
  { role: "reviewer", hint: "Form teams and accept deliverables" },
  { role: "student", hint: "Apply, build, publish portfolio" },
];

/**
 * One-click sign-in for seeded demo accounts. Rendered only when the API reports preview
 * login as enabled (PREVIEW_LOGIN=true and not production); real accounts still use the OTP.
 */
export function PreviewLogins({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [info, setInfo] = useState<PreviewInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<string>("student");

  useEffect(() => {
    get<PreviewInfo>("/auth/preview").then(setInfo).catch(() => setInfo(null));
  }, []);

  if (!info?.enabled || !info.accounts.length) return null;

  async function signIn(email: string) {
    setBusy(email); setError("");
    try {
      const res = await post<{ user: User }>("/auth/preview/login", { email });
      onSignedIn(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Preview login failed.");
    } finally { setBusy(null); }
  }

  const groups = [
    ...GROUPS.map(g => ({ key: g.role as string, label: roleLabel[g.role], hint: g.hint, accounts: info.accounts.filter(a => a.role === g.role && a.status === "active") })),
    { key: "pending", label: "Pending", hint: "See the awaiting-approval screen", accounts: info.accounts.filter(a => a.status !== "active") },
  ].filter(g => g.accounts.length);
  const current = groups.find(g => g.key === tab) ?? groups[0];

  return (
    <section className="preview-logins" aria-labelledby="preview-title">
      <div className="pl-divider"><span>or try a demo account</span></div>
      <div className="pl-head">
        <span className="pl-icon"><FlaskConical size={15} /></span>
        <div>
          <strong id="preview-title">Preview logins</strong>
          <small>Development only · one click, no code · @{info.domain} demo accounts</small>
        </div>
      </div>
      <div className="pl-tabs" role="tablist" aria-label="Demo roles">
        {groups.map(g => (
          <button key={g.key} type="button" role="tab" aria-selected={current.key === g.key} className={current.key === g.key ? "on" : ""} onClick={() => setTab(g.key)}>
            <span className={`pl-dot pl-${g.key}`} />{g.label === "Client partner" ? "Partner" : g.label === "Administrator" ? "Admin" : g.label}
            <small>{g.accounts.length}</small>
          </button>
        ))}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="pl-panel" role="tabpanel" key={current.key}>
        <p className="pl-hint">{current.hint}</p>
        <div className="pl-list">
          {current.accounts.map(a => (
            <button key={a.email} type="button" className="pl-account" disabled={!!busy} aria-busy={busy === a.email} onClick={() => void signIn(a.email)}>
              <Avatar name={a.name || a.email} size="sm" />
              <span className="pl-meta"><b>{a.name || a.email}</b><small>{a.organization || a.email}</small></span>
              {busy === a.email ? <span className="spinner" style={{ width: 14, height: 14 }} /> : <ArrowUpRight size={15} className="pl-go" />}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
