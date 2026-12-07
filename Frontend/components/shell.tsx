import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Bell, Briefcase, ChevronRight, ClipboardCheck, Compass, FolderKanban, GalleryVerticalEnd, LayoutDashboard, LogOut, Menu, Search, Settings, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { useAuth, useToast } from "./providers";
import { LogoReveal } from "./logo-reveal";
import { Avatar, Badge } from "./ui";
import { get, post } from "@/lib/api";
import { firstName, relativeTime, roleLabel } from "@/lib/format";
import type { AppNotification, Role } from "@/lib/types";

interface NavItem { to: string; label: string; icon: ReactNode; roles: Role[] }

const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: <LayoutDashboard />, roles: ["student", "partner", "reviewer", "admin"] },
  { to: "/admin", label: "Admin console", icon: <ShieldCheck />, roles: ["admin"] },
  { to: "/briefs", label: "Client briefs", icon: <Briefcase />, roles: ["student", "partner", "reviewer", "admin"] },
  { to: "/reviews", label: "Review queue", icon: <ClipboardCheck />, roles: ["reviewer", "admin"] },
  { to: "/reviews", label: "Applications", icon: <ClipboardCheck />, roles: ["partner"] },
  { to: "/projects", label: "Projects", icon: <FolderKanban />, roles: ["student", "partner", "reviewer", "admin"] },
  { to: "/portfolio", label: "My portfolio", icon: <GalleryVerticalEnd />, roles: ["student"] },
  { to: "/opportunities", label: "Opportunities", icon: <Compass />, roles: ["student", "partner", "reviewer", "admin"] },
];

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M6 5v7a6 6 0 0 0 12 0V5" /><path d="M12 12v7" opacity=".55" /></svg>
    </span>
  );
}

export function Brand({ to = "/", sub }: { to?: string; sub?: string }) {
  return (
    <Link to={to} className="brand" aria-label="UDYAM home">
      <BrandMark />
      <span>udyam<span className="dot">.</span>{sub && <small>{sub}</small>}</span>
    </Link>
  );
}

function useClickOutside(ref: React.RefObject<HTMLElement | null>, onOutside: () => void) {
  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onOutside(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onOutside(); };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", handler); document.removeEventListener("keydown", onKey); };
  }, [ref, onOutside]);
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close);

  const load = useCallback(async () => {
    try {
      const res = await get<{ items: AppNotification[]; unread: number }>("/notifications");
      setItems(res.items);
      setUnread(res.unread);
    } catch { /* ignore transient polling errors */ }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    return () => window.clearInterval(id);
  }, [load]);

  async function openItem(n: AppNotification) {
    setOpen(false);
    if (!n.readAt) { setItems(list => list.map(i => (i.id === n.id ? { ...i, readAt: new Date().toISOString() } : i))); setUnread(u => Math.max(0, u - 1)); void post(`/notifications/${n.id}/read`); }
    navigate(n.href);
  }

  async function readAll() {
    await post("/notifications/read-all");
    setItems(list => list.map(i => ({ ...i, readAt: i.readAt ?? new Date().toISOString() })));
    setUnread(0);
  }

  return (
    <div className="popover-wrap" ref={ref}>
      <button className="icon-btn round" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} onClick={() => { setOpen(o => !o); if (!open) void load(); }}>
        <Bell />
        {unread > 0 && <span className="badge-count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Notifications">
          <div className="popover-head">
            <div><strong>Notifications</strong><div className="tiny muted">{unread ? `${unread} unread` : "You're all caught up"}</div></div>
            {unread > 0 && <button className="link-btn small" onClick={readAll}>Mark all read</button>}
          </div>
          <div className="popover-list">
            {items.length ? items.map(n => (
              <a key={n.id} href={n.href} className={`notif ${n.readAt ? "" : "unread"}`} onClick={e => { e.preventDefault(); void openItem(n); }}>
                <span className="ndot" />
                <span><strong>{n.title}</strong><p>{n.body}</p><time dateTime={n.createdAt}>{relativeTime(n.createdAt)}</time></span>
              </a>
            )) : <div className="empty" style={{ padding: 28 }}><p>Updates about your briefs, teams and reviews will appear here.</p></div>}
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close);
  if (!user) return null;
  return (
    <div className="popover-wrap" ref={ref}>
      <button className="icon-btn round profile-btn" aria-label="Account menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Avatar name={user.name} size="sm" /><span className="small strong hide-sm" style={{ paddingRight: 6 }}>{firstName(user.name)}</span>
      </button>
      {open && (
        <div className="popover" style={{ width: 260 }}>
          <div className="popover-head"><div className="row"><Avatar name={user.name} /><div style={{ minWidth: 0 }}><strong className="small">{user.name}</strong><div className="tiny muted" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{user.email}</div></div></div></div>
          <div className="menu">
            <Link to="/settings" onClick={close}><UserRound />Profile & settings</Link>
            <Link to="/showcase" onClick={close}><Sparkles />Public showcase</Link>
            <button onClick={async () => { await logout(); navigate("/login"); }}><LogOut />Sign out</button>
          </div>
        </div>
      )}
    </div>
  );
}

const TITLES: Record<string, [string, string]> = {
  dashboard: ["Dashboard", "Explore your projects, deadlines and team activity"],
  admin: ["Admin console", "Approvals, moderation, outcomes and exports"],
  briefs: ["Client briefs", "Verified, real-world work from campus and community partners"],
  reviews: ["Review queue", "Applications and submissions waiting for a decision"],
  projects: ["Projects", "Milestones, evidence, check-ins and reviewer feedback"],
  portfolio: ["Portfolio", "Reviewer-verified case studies you choose to publish"],
  opportunities: ["Opportunities", "Verified internships, referrals and training"],
  settings: ["Settings", "Your profile, skills and preferences"],
};

function SearchPill() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  return (
    <form className="search-pill hide-sm" role="search" onSubmit={e => { e.preventDefault(); navigate(`/briefs${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`); }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search briefs, skills, organisations…" aria-label="Search briefs" />
      <button type="submit" aria-label="Search"><Search /></button>
    </form>
  );
}

function RailLink({ to, label, icon, count, end, onNavigate }: { to: string; label: string; icon: ReactNode; count?: number; end?: boolean; onNavigate?: () => void }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => `rail-link ${isActive ? "active" : ""}`} data-tip={label} aria-label={count ? `${label}, ${count} waiting` : label} onClick={onNavigate}>
      {icon}
      <span className="rail-text">{label}</span>
      {!!count && <span className="rail-badge">{count > 9 ? "9+" : count}</span>}
    </NavLink>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [queueCount, setQueueCount] = useState(0);
  // Sign-in passes { intro } in router state; play the logo reveal once, then drop the state
  // so a refresh or back-navigation doesn't replay it.
  const introState = (location.state as { intro?: "new" | "back" } | null)?.intro;
  const [intro, setIntro] = useState<"new" | "back" | null>(introState ?? null);
  const [introRevealed, setIntroRevealed] = useState(false);
  useEffect(() => {
    if (!introState) return;
    setIntro(introState);
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introState]);

  useEffect(() => { setMenuOpen(false); window.scrollTo({ top: 0 }); }, [location.pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!user || user.status !== "active" || !["reviewer", "admin"].includes(user.role)) return;
    get<unknown[]>("/applications/queue?status=pending").then(r => setQueueCount(r.length)).catch(() => undefined);
  }, [user, location.pathname]);

  if (!user) return null;
  const active = user.status === "active";
  const items = NAV.filter(n => n.roles.includes(user.role) && (active || n.to === "/dashboard"));
  const section = location.pathname.split("/")[1] ?? "";
  const isDashboard = section === "dashboard";
  const [title, subtitle] = TITLES[section] ?? ["Workspace", ""];
  const first = firstName(user.name);
  const close = () => setMenuOpen(false);
  const signOut = async () => { await logout(); notify("info", "Signed out", "See you soon."); navigate("/login"); };

  return (
    <div className={`app ${intro && !introRevealed ? "intro-play" : ""}`}>
      {intro && <LogoReveal greeting={intro === "new" ? `Welcome to UDYAM, ${first}` : `Welcome back, ${first}`} onReveal={() => setIntroRevealed(true)} onDone={() => { setIntro(null); setIntroRevealed(false); }} />}
      <a className="skip-link" href="#main">Skip to content</a>
      {menuOpen && <div className="sidebar-scrim" onClick={close} />}
      <aside className={`rail ${menuOpen ? "open" : ""}`} aria-label="Primary">
        <Link to="/dashboard" className="rail-logo" aria-label="UDYAM dashboard" data-tip="UDYAM"><BrandMark /><span className="rail-text">udyam<span className="dot">.</span><small>{roleLabel[user.role]}</small></span></Link>
        <nav className="rail-pill">
          {items.map(item => <RailLink key={item.label} to={item.to} label={item.label} icon={item.icon} count={item.to === "/reviews" ? queueCount : undefined} onNavigate={close} />)}
          <span className="rail-sep" aria-hidden="true" />
          <RailLink to="/settings" label="Settings" icon={<Settings />} onNavigate={close} />
          <RailLink to="/showcase" label="Public showcase" icon={<Sparkles />} onNavigate={close} />
          <button className="rail-link" data-tip="Sign out" aria-label="Sign out" onClick={signOut}><LogOut /><span className="rail-text">Sign out</span></button>
        </nav>
      </aside>
      <div className="main">
        <header className={`topbar ${scrolled ? "scrolled" : ""}`}>
          <button className="icon-btn round menu-toggle" aria-label="Open menu" onClick={() => setMenuOpen(true)}><Menu /></button>
          {isDashboard ? (
            <div className="hello">
              <h1>Hello, {first}!</h1>
              <p className="hide-sm">{subtitle}</p>
            </div>
          ) : (
            <div className="hello">
              <div className="crumbs hide-sm"><Link to="/dashboard">UDYAM</Link><ChevronRight size={13} /><span>{title}</span></div>
              <p className="hello-title">Hello, {first}!</p>
            </div>
          )}
          <div className="spacer" />
          {user.status === "pending" && <Badge tone="warning" dot>Awaiting approval</Badge>}
          {active && <SearchPill />}
          <Notifications />
          <ProfileMenu />
        </header>
        <main id="main" className="page" key={location.pathname}>{children}</main>
      </div>
    </div>
  );
}
