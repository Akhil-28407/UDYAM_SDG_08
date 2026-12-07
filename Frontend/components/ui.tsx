import { ButtonHTMLAttributes, KeyboardEvent, ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { AlertCircle, AlertTriangle, ArrowLeft, CheckCircle2, Info, Plus, RefreshCcw, Star, Trash2, X } from "lucide-react";
import { avatarHue, initials, type Tone } from "@/lib/format";
import { useCountUp } from "@/lib/hooks";
import type { ApiError } from "@/lib/api";

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-soft" | "accent" | "dark" | "success";

export function Button({ variant = "primary", size, loading, block, icon, children, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "lg"; loading?: boolean; block?: boolean; icon?: ReactNode }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || loading}
      aria-busy={loading || undefined}
      className={`btn ${variant !== "primary" ? `btn-${variant}` : ""} ${size ? `btn-${size}` : ""} ${block ? "btn-block" : ""} ${className}`}
    >
      {loading ? <span className="spinner" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({ to, variant = "primary", size, icon, children, className = "" }: { to: string; variant?: BtnVariant; size?: "sm" | "lg"; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={`btn ${variant !== "primary" ? `btn-${variant}` : ""} ${size ? `btn-${size}` : ""} ${className}`}>
      {icon}
      {children}
    </Link>
  );
}

export function Badge({ tone = "neutral", dot, children, icon }: { tone?: Tone; dot?: boolean; children: ReactNode; icon?: ReactNode }) {
  return (
    <span className={`badge ${tone !== "neutral" ? `badge-${tone}` : ""}`}>
      {dot && <span className="dot" />}
      {icon}
      {children}
    </span>
  );
}

export function StatusBadge({ map, value }: { map: Record<string, [string, Tone]>; value: string }) {
  const [label, tone] = map[value] ?? [value, "neutral"];
  return <Badge tone={tone} dot>{label}</Badge>;
}

export function Avatar({ name, size }: { name?: string | null; size?: "sm" | "lg" | "xl" }) {
  return (
    <span className={`avatar ${size ? `avatar-${size}` : ""}`} style={{ ["--h" as string]: avatarHue(name || "?") }} title={name ?? undefined} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function AvatarStack({ names, max = 4 }: { names: string[]; max?: number }) {
  return (
    <span className="avatar-stack" aria-label={names.join(", ")}>
      {names.slice(0, max).map(n => <Avatar key={n} name={n} size="sm" />)}
      {names.length > max && <span className="avatar avatar-sm" style={{ ["--h" as string]: 210 }}>+{names.length - max}</span>}
    </span>
  );
}

export function PageHead({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="page-head">
      <div>
        {back && <Link className="back-link" to={back.to}><ArrowLeft />{back.label}</Link>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

export function Card({ title, description, actions, children, footer, className = "", pad }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; footer?: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>
          {actions}
        </div>
      )}
      {children !== undefined && <div className={pad === false ? "" : "card-body"}>{children}</div>}
      {footer && <div className="card-foot">{footer}</div>}
    </section>
  );
}

export function StatCard({ label, value, note, icon, tone = "brand" }: { label: string; value: number | string; note?: string; icon: ReactNode; tone?: "brand" | "accent" | "info" | "success" | "warning" }) {
  const numeric = typeof value === "number";
  const animated = useCountUp(numeric ? value : 0);
  return (
    <div className="card stat">
      <span className={`stat-icon ${tone !== "brand" ? tone : ""}`}>{icon}</span>
      <span className="label">{label}</span>
      <span className="value">{numeric ? animated : value}</span>
      {note && <span className="note">{note}</span>}
    </div>
  );
}

export function Progress({ value, tone }: { value: number; tone?: "success" }) {
  return (
    <div className={`progress ${tone ?? ""}`} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function ProgressRing({ value, size = 88, label }: { value: number; size?: number; label?: string }) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const [offset, setOffset] = useState(c);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOffset(c - (c * Math.max(0, Math.min(100, value))) / 100));
    return () => cancelAnimationFrame(id);
  }, [value, c]);
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${value}% ${label ?? "complete"}`}>
      <svg width={size} height={size}>
        <defs>
          <linearGradient id="ringGradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4a8566" />
            <stop offset="100%" stopColor="#d9ad55" />
          </linearGradient>
        </defs>
        <circle className="track" cx={size / 2} cy={size / 2} r={r} />
        <circle className="bar" cx={size / 2} cy={size / 2} r={r} strokeDasharray={c} strokeDashoffset={offset} />
      </svg>
      <span className="ring-label">{value}%{label && <small>{label}</small>}</span>
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty animate-in">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError | null; onRetry?: () => void }) {
  if (!error) return null;
  const notFound = error.status === 404;
  return (
    <div className="card">
      <EmptyState
        icon={<AlertTriangle />}
        title={notFound ? "We couldn't find that" : error.status === 403 ? "You don't have access to this" : "Something went wrong"}
        description={<>{error.message}{error.requestId && <span className="tiny muted" style={{ display: "block", marginTop: 6 }}>Reference: <span className="mono">{error.requestId.slice(0, 8)}</span></span>}</>}
        action={onRetry && !notFound && <Button variant="secondary" icon={<RefreshCcw />} onClick={onRetry}>Try again</Button>}
      />
    </div>
  );
}

export function Skeleton({ height = 16, width = "100%", radius }: { height?: number; width?: number | string; radius?: number }) {
  return <div className="skeleton" style={{ height, width, borderRadius: radius }} aria-hidden="true" />;
}

export function SkeletonCards({ count = 3, height = 180 }: { count?: number; height?: number }) {
  return (
    <div className="grid grid-auto" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div className="card card-pad stack-sm" key={i} style={{ minHeight: height }}>
          <Skeleton height={36} width={36} radius={10} />
          <Skeleton height={18} width="80%" />
          <Skeleton height={12} />
          <Skeleton height={12} width="60%" />
        </div>
      ))}
    </div>
  );
}

export function Banner({ tone = "info", title, children, actions }: { tone?: "info" | "success" | "warning" | "danger" | "brand"; title?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "danger" ? AlertCircle : tone === "warning" ? AlertTriangle : Info;
  return (
    <div className={`banner banner-${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <Icon aria-hidden="true" />
      <div>{title && <strong>{title}</strong>}{children}</div>
      {actions && <div className="banner-actions">{actions}</div>}
    </div>
  );
}

/* ---------- Form controls ---------- */

export function Field({ label, hint, error, required, optional, children, className = "", htmlFor }: { label: ReactNode; hint?: ReactNode; error?: string; required?: boolean; optional?: boolean; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={htmlFor}>{label}{required && <span className="req" aria-hidden="true">*</span>}{optional && <span className="opt">optional</span>}</label>
      {children}
      {error ? <span className="field-error" role="alert"><AlertCircle size={13} />{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, disabled, id }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean; id?: string }) {
  return (
    <label className="checkbox">
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function TagInput({ value, onChange, placeholder, id, invalid, suggestions = [] }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; id?: string; invalid?: boolean; suggestions?: string[] }) {
  const [draft, setDraft] = useState("");
  const listId = useId();
  const add = (raw: string) => {
    const v = raw.trim().replace(/,$/, "");
    if (v && !value.some(x => x.toLowerCase() === v.toLowerCase())) onChange([...value, v]);
    setDraft("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(draft); }
    if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
  };
  return (
    <div className="tag-input" aria-invalid={invalid} onClick={e => (e.currentTarget.querySelector("input") as HTMLInputElement)?.focus()}>
      {value.map(tag => (
        <span className="tag" key={tag}>{tag}<button type="button" aria-label={`Remove ${tag}`} onClick={() => onChange(value.filter(t => t !== tag))}><X /></button></span>
      ))}
      <input id={id} value={draft} list={suggestions.length ? listId : undefined} onChange={e => setDraft(e.target.value)} onKeyDown={onKey} onBlur={() => draft && add(draft)} placeholder={value.length ? "" : placeholder} />
      {suggestions.length > 0 && <datalist id={listId}>{suggestions.map(s => <option key={s} value={s} />)}</datalist>}
    </div>
  );
}

export function ListEditor({ items, onChange, placeholder, addLabel, max = 15 }: { items: string[]; onChange: (v: string[]) => void; placeholder: string; addLabel: string; max?: number }) {
  return (
    <div className="list-editor">
      {items.map((item, i) => (
        <div className="item" key={i}>
          <span className="handle">{i + 1}</span>
          <input className="input" value={item} placeholder={placeholder} onChange={e => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`${addLabel} ${i + 1}`} />
          <Button variant="ghost" className="btn-icon" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))} disabled={items.length <= 1}><Trash2 /></Button>
        </div>
      ))}
      {items.length < max && <div><Button variant="ghost" size="sm" icon={<Plus />} onClick={() => onChange([...items, ""])}>{addLabel}</Button></div>}
    </div>
  );
}

export function StarRating({ value, onChange, size }: { value: number; onChange?: (v: number) => void; size?: number }) {
  if (!onChange) {
    return <span className="stars" aria-label={`${value} out of 5`}>{[1, 2, 3, 4, 5].map(n => <Star key={n} fill={n <= value ? "currentColor" : "none"} style={size ? { width: size, height: size } : undefined} />)}</span>;
  }
  return (
    <span className="star-input" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map(n => (
        <button type="button" key={n} role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= value ? "on" : ""} onClick={() => onChange(n)}>
          <Star fill={n <= value ? "currentColor" : "none"} />
        </button>
      ))}
    </span>
  );
}

/* ---------- Modal ---------- */

export function Modal({ open, onClose, title, description, children, footer, size }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; size?: "lg" }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const focusables = ref.current.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])");
        if (!focusables.length) return;
        const first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => ref.current?.querySelector<HTMLElement>("input, textarea, select, button.btn")?.focus(), 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      window.clearTimeout(t);
      previous?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  // Portal to <body>: an animated ancestor (transform) would otherwise trap the fixed backdrop.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${size === "lg" ? "modal-lg" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="modal-head">
          <div><h2 id={titleId}>{title}</h2>{description && <p>{description}</p>}</div>
          <Button variant="ghost" className="btn-icon btn-sm" aria-label="Close" onClick={onClose}><X /></Button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = "Confirm", tone = "primary", loading }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; description: ReactNode; confirmLabel?: string; tone?: "primary" | "danger"; loading?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={tone === "danger" ? "danger" : "primary"} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <p className="muted">{description}</p>
    </Modal>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(t => (
        <button key={t.value} role="tab" aria-selected={value === t.value} className={`tab ${value === t.value ? "active" : ""}`} onClick={() => onChange(t.value)}>
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="badge badge-brand">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Pagination">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button>
      <span>Page {page} of {pages}</span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</Button>
    </nav>
  );
}

export function OrgLogo({ name }: { name: string }) {
  return <span className="org-logo" aria-hidden="true" style={{ background: `linear-gradient(135deg, hsl(${avatarHue(name)} 45% 22%), hsl(${avatarHue(name)} 55% 38%))` }}>{initials(name)}</span>;
}
