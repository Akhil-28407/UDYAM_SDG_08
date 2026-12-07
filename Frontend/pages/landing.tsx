import { CSSProperties, MouseEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity, ArrowRight, ArrowUpRight, BadgeCheck, Briefcase, CalendarClock, Check, CheckCircle2, ClipboardCheck, Compass, FileCheck2, Flag,
  FolderKanban, GraduationCap, Handshake, Layers, Link2, Lock, MessageSquareText, Rocket, ShieldCheck, Sparkles, Star, TriangleAlert, UserCheck, Users,
} from "lucide-react";
import { Brand, BrandMark } from "@/components/shell";
import { useAuth } from "@/components/providers";
import { ActivityChart, Donut } from "@/components/charts";
import { Avatar, AvatarStack, OrgLogo } from "@/components/ui";
import { get } from "@/lib/api";
import { commitmentLabel, dueLabel } from "@/lib/format";
import { useCountUp, useDocumentTitle, useReveal } from "@/lib/hooks";
import type { ActivityDay, Brief, Opportunity, Page, PortfolioEntry } from "@/lib/types";

/* ---------- Illustrative product data for the hero (not live records) ---------- */

const HERO_DAYS: ActivityDay[] = [3, 5, 2, 4, 6, 9, 4].map((total, i) => ({
  date: new Date(Date.now() - (6 - i) * 86_400_000).toISOString().slice(0, 10),
  total, checkIns: Math.ceil(total / 2), milestones: Math.floor(total / 3), reviews: total - Math.ceil(total / 2) - Math.floor(total / 3),
}));

const HERO_SLICES = [
  { key: "p", label: "In progress", value: 6, color: "var(--chart-1)" },
  { key: "r", label: "In review", value: 3, color: "var(--chart-2)" },
  { key: "c", label: "Changes", value: 1, color: "var(--chart-3)" },
  { key: "a", label: "Accepted", value: 4, color: "var(--chart-4)" },
];

/* ---------- How it works: six steps, each with a small product scene ---------- */

type Tone = "sage" | "wheat" | "lavender" | "rose" | "ink";
interface SceneRow { lead: ReactNode; title: string; sub: string; chip?: { text: string; tone: Tone } }
interface Step { icon: ReactNode; title: string; text: string; scene: { icon: ReactNode; title: string; badge: { text: string; tone: Tone }; rows: SceneRow[]; foot: string } }

const STEPS: Step[] = [
  {
    icon: <FileCheck2 />, title: "Verified client brief",
    text: "A campus or community client describes a real need: scope, acceptance criteria, milestones and a named reviewer. An administrator approves it before students see it.",
    scene: { icon: <Briefcase />, title: "Inventory tracker for a handloom cooperative", badge: { text: "Approved by admin", tone: "sage" }, foot: "60h · Stipend · Team of 3",
      rows: [
        { lead: <Check />, title: "Stock in/out recorded in under 30 seconds", sub: "Acceptance criterion 1" },
        { lead: <Check />, title: "Orders sortable by due date", sub: "Acceptance criterion 2" },
        { lead: <Flag />, title: "4 dated milestones", sub: "Discovery → Prototype → MVP → Handover", chip: { text: "Planned", tone: "ink" } },
      ] },
  },
  {
    icon: <Users />, title: "Apply & get assigned",
    text: "Students apply with a short approach note and explicit consent. The assigned reviewer accepts applicants, and UDYAM forms the team workspace automatically.",
    scene: { icon: <Users />, title: "Applications · MHC-01", badge: { text: "Reviewer decides", tone: "lavender" }, foot: "Team MHC-01-T1 created on acceptance",
      rows: [
        { lead: <Avatar name="Aarav Reddy" size="sm" />, title: "Aarav Reddy", sub: "React · Node.js · UX research", chip: { text: "Accepted", tone: "sage" } },
        { lead: <Avatar name="Meghana Iyer" size="sm" />, title: "Meghana Iyer", sub: "SQL · Interviews", chip: { text: "Accepted", tone: "sage" } },
        { lead: <Avatar name="Sai Charan" size="sm" />, title: "Sai Charan", sub: "Python · Data", chip: { text: "Pending", tone: "wheat" } },
      ] },
  },
  {
    icon: <CalendarClock />, title: "Build with milestones",
    text: "Teams move through dated milestones. A milestone can't be completed without an evidence link, and check-ins keep the client and reviewer in the loop.",
    scene: { icon: <FolderKanban />, title: "Team MHC-01-T1", badge: { text: "In progress", tone: "sage" }, foot: "3 check-ins this week · next due in 8 days",
      rows: [
        { lead: <CheckCircle2 />, title: "Discovery interview & workflow map", sub: "github.com/udyam-demo/…", chip: { text: "Evidence", tone: "sage" } },
        { lead: <Activity />, title: "Clickable prototype tested with 3 weavers", sub: "Due 15 Dec", chip: { text: "In progress", tone: "wheat" } },
        { lead: <MessageSquareText />, title: "Should stock be tracked per colour?", sub: "Question from Aarav", chip: { text: "Question", tone: "lavender" } },
      ] },
  },
  {
    icon: <ClipboardCheck />, title: "Reviewer acceptance",
    text: "Submission unlocks only when every milestone is done and every criterion is self-checked. The reviewer verifies each criterion, then accepts or requests changes.",
    scene: { icon: <ClipboardCheck />, title: "Review · MHC-01-T1", badge: { text: "Accepted", tone: "sage" }, foot: "Dr. Anitha Rao · ★★★★★",
      rows: [
        { lead: <Check />, title: "Stock in/out under 30 seconds", sub: "Verified on a phone", chip: { text: "Met", tone: "sage" } },
        { lead: <Check />, title: "Orders sortable by due date", sub: "Verified", chip: { text: "Met", tone: "sage" } },
        { lead: <Check />, title: "Handover guide reviewed by client", sub: "Signed off by Ravi Teja", chip: { text: "Met", tone: "sage" } },
      ] },
  },
  {
    icon: <BadgeCheck />, title: "Verified portfolio",
    text: "Accepted work becomes a case study with the reviewer's decision attached. It stays private until the student gives versioned consent, and confidential briefs never publish.",
    scene: { icon: <BadgeCheck />, title: "Cooperative inventory tracker", badge: { text: "Verified by reviewer", tone: "sage" }, foot: "Consent v1 · withdraw any time",
      rows: [
        { lead: <Lock />, title: "Private until you publish", sub: "Only you can see this draft", chip: { text: "Private", tone: "ink" } },
        { lead: <ShieldCheck />, title: "Publication consent", sub: "portfolio-consent-v1", chip: { text: "Given", tone: "sage" } },
        { lead: <Link2 />, title: "udyam.app/p/cooperative-inventory", sub: "Public case study", chip: { text: "Live", tone: "lavender" } },
      ] },
  },
  {
    icon: <Compass />, title: "Verified opportunities",
    text: "Internships, referrals and training, each checked by a reviewer who didn't post it and re-verified on a schedule. Stale listings are flagged, not left to mislead.",
    scene: { icon: <Compass />, title: "Opportunity directory", badge: { text: "Re-verified", tone: "sage" }, foot: "Small-group counts shown as <5",
      rows: [
        { lead: <BadgeCheck />, title: "Data analyst intern", sub: "Hyderabad analytics firm", chip: { text: "Verified", tone: "sage" } },
        { lead: <BadgeCheck />, title: "Design mentorship cohort", sub: "Design meetup group", chip: { text: "Verified", tone: "sage" } },
        { lead: <TriangleAlert />, title: "Skills scheme enrolment", sub: "Review due date passed", chip: { text: "Stale", tone: "rose" } },
      ] },
  },
];

const STEP_MS = 5200;

function HowItWorks() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useMemo(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches, []);
  const step = STEPS[active];

  return (
    <div className={`lp-how ${paused ? "paused" : ""}`} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <ol className="lp-steps" role="tablist" aria-label="How UDYAM works">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <button role="tab" aria-selected={i === active} className={`lp-step ${i === active ? "on" : ""} ${i < active ? "past" : ""}`} onClick={() => setActive(i)}>
              <span className="lp-step-icon">{s.icon}</span>
              <span className="lp-step-text">
                <small>Step {String(i + 1).padStart(2, "0")}</small>
                <b>{s.title}</b>
                {i === active && <span className="lp-step-desc">{s.text}</span>}
              </span>
              {i === active && (
                <span className="lp-step-bar" aria-hidden="true">
                  <i key={active} style={{ animationDuration: `${STEP_MS}ms` }} onAnimationEnd={reduced ? undefined : () => setActive(a => (a + 1) % STEPS.length)} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>

      <div className="lp-scene-wrap" role="tabpanel" aria-label={step.title}>
        <div className="lp-scene-glow" aria-hidden="true" />
        <div className="lp-scene" key={active}>
          <div className="lp-scene-head">
            <span className="lp-scene-icon">{step.scene.icon}</span>
            <b>{step.scene.title}</b>
            <span className={`lp-chip ${step.scene.badge.tone}`}>{step.scene.badge.text}</span>
          </div>
          <ul>
            {step.scene.rows.map((r, i) => (
              <li key={r.title} style={{ animationDelay: `${120 + i * 110}ms` }}>
                <span className="lp-row-lead">{r.lead}</span>
                <span className="lp-row-main"><b>{r.title}</b><small>{r.sub}</small></span>
                {r.chip && <span className={`lp-chip ${r.chip.tone}`}>{r.chip.text}</span>}
              </li>
            ))}
          </ul>
          <div className="lp-scene-foot">{step.scene.foot}</div>
        </div>
        <div className="lp-scene-count" aria-hidden="true">{String(active + 1).padStart(2, "0")}<small>/06</small></div>
      </div>
    </div>
  );
}

/* ---------- Hero product composition with mouse parallax ---------- */

function HeroVisual() {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", String((e.clientX - r.left) / r.width - 0.5));
    el.style.setProperty("--my", String((e.clientY - r.top) / r.height - 0.5));
  };
  const reset = () => { ref.current?.style.setProperty("--mx", "0"); ref.current?.style.setProperty("--my", "0"); };

  return (
    <div className="lp-visual" ref={ref} onMouseMove={onMove} onMouseLeave={reset} aria-hidden="true">
      <div className="lp-app layer" style={{ "--d": 10 } as CSSProperties}>
        <div className="lp-app-rail"><BrandMark /><i className="on" /><i /><i /><i /><i /></div>
        <div className="lp-app-main">
          <div className="lp-app-top"><div><b>Hello, Meghana!</b><small>Explore your projects and activity</small></div><span className="lp-app-search" /></div>
          <div className="lp-app-kpis">
            {[["Active projects", "3", "sage"], ["Accepted", "4", "lavender"], ["This week", "33", "wheat"]].map(([l, v, t]) => (
              <div key={l} className="lp-app-kpi"><span className={`dot ${t}`} /><small>{l}</small><b>{v}</b></div>
            ))}
          </div>
          <div className="lp-app-charts">
            <div className="lp-app-card"><small>Delivery activity</small><ActivityChart days={HERO_DAYS} /></div>
            <div className="lp-app-card"><small>Project status</small><Donut slices={HERO_SLICES} centerLabel="projects" /></div>
          </div>
        </div>
      </div>
      <div className="lp-float f1 layer" style={{ "--d": 26 } as CSSProperties}>
        <span className="lp-float-icon sage"><BadgeCheck /></span>
        <div><b>Deliverable accepted</b><small><span className="stars">★★★★★</span> Dr. Anitha Rao</small></div>
      </div>
      <div className="lp-float f2 layer" style={{ "--d": 34 } as CSSProperties}>
        <span className="lp-float-icon wheat"><MessageSquareText /></span>
        <div><b>New check-in</b><small>“Prototype tested with weavers”</small></div>
      </div>
      <div className="lp-float f3 dark layer" style={{ "--d": 20 } as CSSProperties}>
        <span className="lp-float-icon green"><Check /></span>
        <div><b>Milestone completed</b><small>Evidence attached · MHC-01-T1</small></div>
      </div>
    </div>
  );
}

function Counter({ value, label, suffix = "" }: { value: number; label: string; suffix?: string }) {
  const n = useCountUp(value, 1400);
  return <div className="lp-stat"><b>{n}{suffix}</b><span>{label}</span></div>;
}

const ROLES = [
  { key: "student", icon: <GraduationCap />, title: "Students", text: "Find briefs that match your skills and build evidence you can actually show.", points: ["Apply with a short approach note", "Milestones, evidence links & check-ins", "Consent-based public portfolio"], cta: "Find a brief" },
  { key: "partner", icon: <Handshake />, title: "Client partners", text: "Campus departments, local enterprises and community groups.", points: ["Structured brief with acceptance criteria", "Choose an approved reviewer", "Follow delivery in real time"], cta: "Post a brief" },
  { key: "reviewer", icon: <UserCheck />, title: "Reviewers & mentors", text: "Faculty and industry mentors who form teams and sign off work.", points: ["Assign teams from applications", "Criteria-based accept or revise", "Feedback stays on the record"], cta: "Join as reviewer" },
];

export default function LandingPage() {
  useDocumentTitle("");
  const { user } = useAuth();
  const [briefs, setBriefs] = useState<Page<Brief> | null>(null);
  const [cases, setCases] = useState<Page<PortfolioEntry> | null>(null);
  const [opps, setOpps] = useState<Page<Opportunity> | null>(null);
  const [scrolled, setScrolled] = useState(false);
  useReveal([briefs, cases, opps]);

  useEffect(() => {
    const empty = { items: [], total: 0, page: 1, limit: 3, pages: 1 };
    get<Page<Brief>>("/briefs?limit=3").then(setBriefs).catch(() => setBriefs(empty));
    get<Page<PortfolioEntry>>("/portfolio/public?limit=3").then(setCases).catch(() => setCases(empty));
    get<Page<Opportunity>>("/opportunities?limit=12").then(setOpps).catch(() => setOpps({ ...empty, limit: 12 }));
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Organisations behind live briefs and verified opportunities (real records, not logos we don't own).
  const orgs = useMemo(() => {
    const names = [...(briefs?.items ?? []).map(b => b.organization), ...(opps?.items ?? []).map(o => o.organization)];
    return Array.from(new Set(names.map(n => n.replace(/\s*\(synthetic\)\s*/i, "").trim()).filter(Boolean)));
  }, [briefs, opps]);

  const cta = user ? { to: "/dashboard", label: "Open your workspace" } : { to: "/login", label: "Get started free" };

  return (
    <div className="lp">
      <header className={`lp-nav ${scrolled ? "scrolled" : ""}`}>
        <Brand />
        <nav aria-label="Sections" className="lp-nav-pill">
          <a href="#how">How it works</a><a href="#roles">Who it's for</a><a href="#briefs">Live briefs</a><Link to="/showcase">Showcase</Link>
        </nav>
        <div className="lp-nav-right">
          {user ? <Link to="/dashboard" className="btn btn-dark">Dashboard <ArrowRight /></Link> : <><Link to="/login" className="btn btn-ghost hide-sm">Sign in</Link><Link to="/login" className="btn btn-dark">Get started <ArrowRight /></Link></>}
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-bg" aria-hidden="true"><i className="o1" /><i className="o2" /></div>
        <div className="lp-hero-copy">
          <span className="lp-pill"><i />SDG 8 · Decent work & economic growth · KL University pilot</span>
          <h1>
            <span className="lp-line" style={{ animationDelay: ".05s" }}>Turn skills into</span>
            <span className="lp-line" style={{ animationDelay: ".15s" }}><em>client-accepted</em> work</span>
            <span className="lp-line" style={{ animationDelay: ".25s" }}>and a portfolio that proves it.</span>
          </h1>
          <p>UDYAM runs real campus and community briefs end to end: a verified request, a team, dated milestones with evidence, a named reviewer's sign-off, then a consent-based public portfolio.</p>
          <div className="lp-cta">
            <Link to={cta.to} className="btn btn-dark btn-lg">{cta.label} <ArrowRight /></Link>
            <a href="#how" className="btn btn-secondary btn-lg">See how it works</a>
          </div>
          <div className="lp-proof">
            <AvatarStack names={["Aarav Reddy", "Meghana Iyer", "Dr. Anitha Rao", "Priya Sharma", "Ravi Teja"]} max={5} />
            <span><b>Students, clients & reviewers</b> working on one accountable record</span>
          </div>
        </div>
        <HeroVisual />
      </section>

      {orgs.length >= 3 && (
        <section className="lp-orgs" aria-label="Organisations with live briefs and verified opportunities">
          <span className="lp-orgs-label">Live briefs & verified opportunities from</span>
          <div className="lp-marquee">
            <div className="lp-marquee-track">
              {[...orgs, ...orgs].map((o, i) => <span key={`${o}-${i}`} aria-hidden={i >= orgs.length}><OrgLogo name={o} />{o}</span>)}
            </div>
          </div>
        </section>
      )}

      <section className="lp-stats" data-reveal>
        <Counter value={briefs?.total ?? 0} label="Open client briefs right now" />
        <Counter value={cases?.total ?? 0} label="Reviewer-verified case studies" />
        <Counter value={opps?.total ?? 0} label="Verified opportunities" />
        <Counter value={0} label="Invented experiences or rankings" />
      </section>

      <section className="lp-section" id="how">
        <div className="lp-head" data-reveal>
          <span className="eyebrow">How UDYAM works</span>
          <h2>One accountable workflow, from request to reviewed result</h2>
          <p>Every step leaves a dated, auditable record, so students, clients and reviewers always know the status and the next action.</p>
        </div>
        <div data-reveal><HowItWorks /></div>
      </section>

      <section className="lp-section" id="roles">
        <div className="lp-head" data-reveal>
          <span className="eyebrow">Role-based by design</span>
          <h2>Each person sees exactly what they need</h2>
          <p>Least-privilege access is enforced on the server, not just hidden in the interface.</p>
        </div>
        <div className="lp-bento">
          {ROLES.map((r, i) => (
            <article key={r.key} className={`lp-role ${r.key}`} data-reveal style={{ transitionDelay: `${i * 90}ms` }}>
              <span className="lp-role-icon">{r.icon}</span>
              <h3>{r.title}</h3>
              <p>{r.text}</p>
              <ul>{r.points.map(p => <li key={p}><Check />{p}</li>)}</ul>
              <Link to={user ? "/dashboard" : "/login"} className="lp-role-link">{r.cta} <ArrowUpRight /></Link>
            </article>
          ))}
          <article className="lp-role admin" data-reveal style={{ transitionDelay: "270ms" }}>
            <div>
              <span className="lp-role-icon"><ShieldCheck /></span>
              <h3>Administrators & service owner</h3>
              <p>Approve people and briefs, keep listings fresh and hand the service over cleanly after student turnover.</p>
            </div>
            <div className="lp-admin-tiles">
              <div><Users /><b>Role approvals</b><small>Partners & reviewers</small></div>
              <div><FileCheck2 /><b>Brief moderation</b><small>Publish or request changes</small></div>
              <div><Activity /><b>Outcome indicators</b><small>Live, small groups suppressed</small></div>
              <div><Layers /><b>Audit log & CSV</b><small>Pseudonymous exports</small></div>
            </div>
          </article>
        </div>
      </section>

      <section className="lp-section" id="briefs">
        <div className="lp-head row" data-reveal>
          <div><span className="eyebrow">Live now</span><h2>Open client briefs</h2></div>
          <Link to={user ? "/briefs" : "/login"} className="btn btn-secondary">Browse all briefs <ArrowRight /></Link>
        </div>
        {briefs && briefs.items.length > 0 ? (
          <div className="lp-briefs">
            {briefs.items.map((b, i) => (
              <Link to={user ? `/briefs/${b.id}` : "/login"} state={{ from: `/briefs/${b.id}` }} key={b.id} className="lp-brief" data-reveal style={{ transitionDelay: `${i * 90}ms` }}>
                <div className="lp-brief-top"><OrgLogo name={b.organization} /><span>{b.organization}</span><span className="lp-chip sage">{commitmentLabel[b.commitment]}</span></div>
                <h3>{b.title}</h3>
                <p>{b.problem}</p>
                <div className="tags">{b.skills.slice(0, 3).map(s => <span className="tag" key={s}>{s}</span>)}</div>
                <div className="lp-brief-foot"><span><Layers />{b.effortHours}h</span><span><CalendarClock />{dueLabel(b.applyBy).replace("left", "to apply")}</span><ArrowUpRight className="go" /></div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="lp-empty" data-reveal>{briefs ? "New briefs are being verified. Check back soon." : "Loading live briefs…"}</div>
        )}
      </section>

      {cases && cases.items.length > 0 && (
        <section className="lp-section">
          <div className="lp-head row" data-reveal>
            <div><span className="eyebrow">Showcase</span><h2>Reviewer-verified student work</h2></div>
            <Link to="/showcase" className="btn btn-secondary">View showcase <ArrowRight /></Link>
          </div>
          <div className="lp-briefs">
            {cases.items.map((c, i) => (
              <Link key={c.id} to={`/p/${c.slug}`} className="lp-case" data-reveal style={{ transitionDelay: `${i * 90}ms` }}>
                <div className="lp-case-cover"><span className="lp-chip glass"><BadgeCheck />Verified by reviewer</span></div>
                <div className="lp-case-body">
                  <h3>{c.title}</h3>
                  <p>{c.summary}</p>
                  <div className="lp-case-foot"><span><Avatar name={c.owner.name} size="sm" />{c.owner.name}</span>{c.verification?.rating ? <span className="rating"><Star />{c.verification.rating}/5</span> : null}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="lp-section">
        <div className="lp-principles" data-reveal>
          <div className="lp-principles-head">
            <span className="eyebrow">Our principles</span>
            <h2>Honest by default</h2>
          </div>
          {[
            { icon: <ShieldCheck />, title: "No invented experience", text: "No candidate ranking and no inflated claims. A portfolio item exists only after a named reviewer accepts real work." },
            { icon: <Lock />, title: "Private until consent", text: "Case studies stay private until the student agrees to versioned publication consent. Confidential briefs never publish." },
            { icon: <Sparkles />, title: "Built for handover", text: "Audit history, CSV exports and outcome indicators let the service owner continue after student turnover." },
          ].map(p => (
            <div key={p.title} className="lp-principle"><span>{p.icon}</span><h3>{p.title}</h3><p>{p.text}</p></div>
          ))}
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-final" data-reveal>
          <div className="lp-final-mark" aria-hidden="true"><BrandMark /><i /><i /></div>
          <h2>Bring a real request.<br />Build something that matters.</h2>
          <p>Join as a student, client partner or reviewer. Sign in with just your email.</p>
          <div className="lp-cta center">
            <Link to={cta.to} className="btn btn-accent btn-lg"><Rocket />{cta.label}</Link>
            <Link to="/showcase" className="btn btn-lg lp-btn-glass">See verified work <ArrowUpRight /></Link>
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <Brand />
        <span>A KL University software-first SDG 8 project · Synthetic demo data only</span>
        <span className="row"><Briefcase size={14} />Real work. Clear agreements. Honest reviews.</span>
      </footer>
    </div>
  );
}
