import { ClipboardEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";

import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, Briefcase, Check, CheckCircle2, Clock3, FileCheck2, GraduationCap, KeyRound, Mail, ShieldCheck, Sparkles, Terminal, UserCheck, UserRound } from "lucide-react";
import { useAuth, useToast } from "@/components/providers";
import { Brand } from "@/components/shell";
import { Banner, Button, Field } from "@/components/ui";
import { PreviewLogins } from "@/components/preview-logins";
import { ApiError, post } from "@/lib/api";
import { useDocumentTitle } from "@/lib/hooks";
import type { User } from "@/lib/types";

type Step = "email" | "code" | "profile";

function OtpInput({ value, onChange, error, disabled, onComplete }: { value: string; onChange: (v: string) => void; error?: boolean; disabled?: boolean; onComplete: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const set = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, 6);
    onChange(clean);
    if (clean.length === 6) onComplete(clean);
  };

  const onInput = (i: number, raw: string) => {
    const d = raw.replace(/\D/g, "");
    if (!d) return;
    if (d.length > 1) { set(d); refs.current[Math.min(5, d.length - 1)]?.focus(); return; }
    const arr = [...digits]; arr[i] = d;
    set(arr.join(""));
    refs.current[i + 1]?.focus();
  };

  const onKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      const arr = [...digits];
      if (arr[i]) { arr[i] = ""; onChange(arr.join("")); }
      else if (i > 0) { arr[i - 1] = ""; onChange(arr.join("")); refs.current[i - 1]?.focus(); }
    }
    if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
    if (e.key === "ArrowRight" && i < 5) refs.current[i + 1]?.focus();
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (text) { set(text); refs.current[Math.min(5, text.length - 1)]?.focus(); }
  };

  return (
    <div className={`otp ${error ? "error" : ""}`} role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={el => { refs.current[i] = el; }}
          value={d}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={6}
          aria-label={`Digit ${i + 1}`}
          className={d ? "filled" : ""}
          disabled={disabled}
          autoFocus={i === 0}
          onChange={e => onInput(i, e.target.value)}
          onKeyDown={e => onKey(i, e)}
          onPaste={onPaste}
          onFocus={e => e.target.select()}
        />
      ))}
    </div>
  );
}

const ROLES = [
  { value: "student", icon: <GraduationCap />, title: "Student", text: "Apply to real client briefs, build with a team and earn reviewed portfolio work." },
  { value: "partner", icon: <Briefcase />, title: "Client partner", text: "Campus department, local enterprise or community client posting real work. Needs admin approval." },
  { value: "reviewer", icon: <UserCheck />, title: "Reviewer / mentor", text: "Faculty or industry mentor who assigns teams and signs off deliverables. Needs admin approval." },
] as const;

const TICKER = [
  { icon: <GraduationCap />, who: "Students", text: "apply to verified briefs and build with a team" },
  { icon: <Briefcase />, who: "Client partners", text: "post real problems with clear acceptance criteria" },
  { icon: <UserCheck />, who: "Reviewers", text: "form teams and sign off deliverables" },
  { icon: <BadgeCheck />, who: "Portfolios", text: "show only reviewer-accepted work, published with consent" },
];

const STAGE_BARS = [38, 62, 30, 46, 74, 92, 54];

function RoleTicker() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI(n => (n + 1) % TICKER.length), 3600);
    return () => window.clearInterval(id);
  }, []);
  const t = TICKER[i];
  return (
    <div className="ticker" aria-live="off">
      <span className="ticker-icon" key={`i${i}`}>{t.icon}</span>
      <p key={`t${i}`}><b>{t.who}</b> {t.text}</p>
      <span className="ticker-dots" aria-hidden="true">{TICKER.map((_, n) => <i key={n} className={n === i ? "on" : ""} />)}</span>
    </div>
  );
}

function AuthShowcase() {
  return (
    <section className="auth-art2">
      <div className="auth-art2-top">
        <Brand />
        <Link to="/showcase" className="see-link">Public showcase <ArrowUpRight size={14} /></Link>
      </div>

      <div className="auth-copy">
        <span className="auth-chip"><i />SDG 8 · KL University pilot</span>
        <h1>Real client work.<br /><em>Reviewed.</em> Portfolio-ready.</h1>
        <p>UDYAM turns verified campus and community briefs into team projects, with milestones, evidence and a named reviewer's sign-off.</p>
      </div>

      <div className="auth-stage" aria-hidden="true">
        <div className="st-card st-chart">
          <div className="st-head"><b>Delivery activity</b><span>This week</span></div>
          <div className="st-bars">
            {STAGE_BARS.map((h, i) => <i key={i} className={i === 5 ? "hot" : ""} style={{ height: `${h}%`, animationDelay: `${i * 0.12}s` }} />)}
          </div>
          <div className="st-x">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
        </div>
        <div className="st-card st-kpi">
          <span className="st-icon"><BadgeCheck /></span>
          <div><small>Accepted outcomes</small><b>12 <em>↗ 18%</em></b></div>
        </div>
        <div className="st-card st-donut">
          <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" className="d1" /><circle cx="32" cy="32" r="24" className="d2" /><circle cx="32" cy="32" r="24" className="d3" /></svg>
          <div><small>Projects</small><b>3 active</b></div>
        </div>
        <div className="st-toast">
          <span className="st-check"><Check /></span>
          <div><b>Milestone completed</b><small>Evidence attached · MHC-01-T1</small></div>
        </div>
      </div>

      <RoleTicker />
    </section>
  );
}

const STEPS = [
  { key: "email", label: "Email", icon: <Mail /> },
  { key: "code", label: "Verify", icon: <KeyRound /> },
  { key: "profile", label: "Profile", icon: <UserRound /> },
] as const;

function Stepper({ index }: { index: number }) {
  return (
    <ol className="auth-steps" aria-label={`Step ${index + 1} of 3`}>
      {STEPS.map((s, i) => (
        <li key={s.key} className={i < index ? "done" : i === index ? "current" : ""} aria-current={i === index ? "step" : undefined}>
          <span className="as-dot">{i < index ? <Check /> : s.icon}</span>
          <span className="as-label">{s.label}</span>
          {i < STEPS.length - 1 && <span className="as-line" aria-hidden="true"><i /></span>}
        </li>
      ))}
    </ol>
  );
}

function formatClock(sec: number) {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

export default function LoginPage() {
  useDocumentTitle("Sign in");
  const { user, setUser, loading } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [delivery, setDelivery] = useState<"email" | "console">("email");
  const [cooldown, setCooldown] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [role, setRole] = useState<"student" | "partner" | "reviewer">("student");
  // Set once this page signs someone in, so the "already signed in" redirect below doesn't race our navigate().
  const signingIn = useRef(false);

  useEffect(() => {
    if (!cooldown) return;
    const id = window.setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  useEffect(() => {
    if (step !== "code") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [step]);

  useEffect(() => {
    if (user?.status === "onboarding") setStep("profile");
  }, [user]);

  if (!loading && user && user.status !== "onboarding" && !signingIn.current) return <Navigate to={from ?? "/dashboard"} replace />;

  const enter = (u: User, intro: "new" | "back") => {
    signingIn.current = true;
    setUser(u);
    navigate(intro === "new" ? "/dashboard" : from ?? "/dashboard", { replace: true, state: { intro } });
  };

  async function requestCode(e?: FormEvent) {
    e?.preventDefault();
    setError(""); setFields({});
    setBusy(true);
    try {
      const res = await post<{ resendInSeconds: number; expiresInSeconds: number; delivery: "email" | "console" }>("/auth/otp/request", { email });
      setDelivery(res.delivery);
      setCooldown(res.resendInSeconds);
      setExpiresAt(Date.now() + res.expiresInSeconds * 1000);
      setNow(Date.now());
      setCode("");
      setStep("code");
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? "" : err.message);
        if (err.retryAfter) { setCooldown(err.retryAfter); setStep("code"); }
      } else setError("Something went wrong.");
    } finally { setBusy(false); }
  }

  async function verify(value = code) {
    if (value.length !== 6 || busy) return;
    setError(""); setFields({});
    setBusy(true);
    try {
      const res = await post<{ user: User }>("/auth/otp/verify", { email, code: value });
      if (res.user.status === "onboarding") { setUser(res.user); setStep("profile"); }
      else enter(res.user, "back");
    } catch (err) {
      if (err instanceof ApiError) { setFields(err.fields); setError(err.fields.code ? "" : err.message); }
      setCode("");
    } finally { setBusy(false); }
  }

  async function finishProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(""); setFields({});
    setBusy(true);
    try {
      const res = await post<{ user: User }>("/auth/onboarding", { name: form.get("name"), role, organization: form.get("organization") || undefined, headline: form.get("headline") || undefined });
      if (res.user.status === "pending") notify("info", "Your profile is ready", "An administrator will approve your role shortly.");
      enter(res.user, "new");
    } catch (err) {
      if (err instanceof ApiError) { setFields(err.fields); setError(Object.keys(err.fields).length ? "" : err.message); }
    } finally { setBusy(false); }
  }

  const stepIndex = step === "email" ? 0 : step === "code" ? 1 : 2;
  const remaining = Math.max(0, Math.round((expiresAt - now) / 1000));
  const domain = email.includes("@") ? email.split("@")[1] : "";

  return (
    <div className="auth2">
      <AuthShowcase />

      <section className="auth-panel2">
        <div className="auth-card2">
          <Stepper index={stepIndex} />
          <div className="auth-step" key={step}>
            {step === "email" && (
              <form onSubmit={requestCode} noValidate>
                <h2>Sign in or create an account</h2>
                <p className="lead">Enter your email and we'll send a 6-digit code. There's no password to remember.</p>
                <div className="stack">
                  <Field label="Email address" htmlFor="email" error={fields.email} required>
                    <div className="input-icon input-xl"><Mail /><input id="email" className="input" type="email" autoComplete="email" autoFocus required placeholder="you@kluniversity.in" value={email} onChange={e => setEmail(e.target.value)} aria-invalid={!!fields.email} /></div>
                  </Field>
                  {error && <Banner tone="danger">{error}</Banner>}
                  <Button type="submit" variant="dark" size="lg" block loading={busy} disabled={!email}>Continue with email <ArrowRight /></Button>
                </div>
                <ul className="auth-trust">
                  <li><ShieldCheck />Codes are hashed and expire in 10 minutes</li>
                  <li><FileCheck2 />Only reviewer-accepted work reaches your portfolio</li>
                </ul>
                <PreviewLogins onSignedIn={u => enter(u, "back")} />
              </form>
            )}

            {step === "code" && (
              <div>
                <button className="back-link link-btn" onClick={() => { setStep("email"); setError(""); setFields({}); }}><ArrowLeft size={16} />Use a different email</button>
                <div className="mail-badge"><Mail /><span className="mail-ping" /></div>
                <h2>Check your inbox</h2>
                <p className="lead">We sent a 6-digit code to <strong style={{ color: "var(--ink-900)" }}>{email}</strong>.{domain && delivery === "email" ? <> It can take a minute to reach {domain}.</> : null}</p>
                <form className="stack" onSubmit={e => { e.preventDefault(); void verify(); }}>
                  <OtpInput value={code} onChange={v => { setCode(v); setFields({}); }} error={!!fields.code} disabled={busy} onComplete={v => void verify(v)} />
                  <div className="otp-meta">
                    {fields.code ? <span className="field-error" role="alert">{fields.code}</span> : <span className={`otp-timer ${remaining < 60 ? "low" : ""}`}><Clock3 size={14} />{remaining > 0 ? <>Code expires in <b>{formatClock(remaining)}</b></> : "Code expired. Request a new one."}</span>}
                    <button type="button" className="link-btn small" disabled={cooldown > 0 || busy} onClick={() => void requestCode()}>{cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}</button>
                  </div>
                  {error && <Banner tone="danger">{error}</Banner>}
                  {delivery === "console" && (
                    <Banner tone="info" title="Development mode">
                      <span className="row small" style={{ gap: 6 }}><Terminal size={14} />SMTP isn't configured, so the code is printed in the API server console.</span>
                    </Banner>
                  )}
                  <Button type="submit" variant="dark" size="lg" block loading={busy} disabled={code.length !== 6}>Verify & continue</Button>
                  <p className="small muted" style={{ textAlign: "center" }}>Can't find it? Check spam or promotions.</p>
                </form>
              </div>
            )}

            {step === "profile" && (
              <form onSubmit={finishProfile} noValidate>
                <h2>Set up your profile</h2>
                <p className="lead">Tell us who you are and how you'll use UDYAM.</p>
                <div className="stack">
                  <Field label="Full name" htmlFor="name" error={fields.name} required>
                    <input id="name" name="name" className="input" autoComplete="name" autoFocus required placeholder="Name you use for project work" aria-invalid={!!fields.name} />
                  </Field>
                  <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                    <legend className="field-label" style={{ marginBottom: 8 }}>I'm joining as</legend>
                    <div className="role-cards">
                      {ROLES.map(r => (
                        <label key={r.value} className="role-card">
                          <input type="radio" name="role" value={r.value} checked={role === r.value} onChange={() => setRole(r.value)} />
                          <span className="ri">{r.icon}</span>
                          <span><strong>{r.title}</strong><small>{r.text}</small></span>
                          <span className="rc-check" aria-hidden="true"><CheckCircle2 /></span>
                        </label>
                      ))}
                    </div>
                    {fields.role && <span className="field-error">{fields.role}</span>}
                  </fieldset>
                  <Field label={role === "student" ? "College & programme" : "Organisation"} htmlFor="organization" optional error={fields.organization}>
                    <input id="organization" name="organization" className="input" autoComplete="organization" placeholder={role === "student" ? "KL University · B.Tech CSE" : "Department, enterprise or community group"} />
                  </Field>
                  <Field label="One-line headline" htmlFor="headline" optional error={fields.headline}>
                    <input id="headline" name="headline" className="input" placeholder={role === "student" ? "e.g. Front-end learner who loves accessible design" : "e.g. Operations lead"} />
                  </Field>
                  {error && <Banner tone="danger">{error}</Banner>}
                  <Button type="submit" variant="dark" size="lg" block loading={busy}>Enter UDYAM <Sparkles /></Button>
                </div>
              </form>
            )}
          </div>
          <p className="auth-foot">By continuing you agree to use UDYAM for genuine, approved project work. We only store what's needed to run your projects.</p>
        </div>
      </section>
    </div>
  );
}
