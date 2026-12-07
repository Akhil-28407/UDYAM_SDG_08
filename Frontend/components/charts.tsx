import { ReactNode, useId, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, MoreHorizontal } from "lucide-react";
import { useCountUp } from "@/lib/hooks";
import type { ActivityDay } from "@/lib/types";

/* ---------- KPI card ---------- */

export function KpiCard({ label, value, icon, tone = "sage", to, delta, note }: {
  label: string;
  value: number;
  icon: ReactNode;
  tone?: "sage" | "lavender" | "wheat" | "sky";
  to?: string;
  /** Change vs. a previous period; omitted when there is no honest comparison. */
  delta?: { value: number; label: string };
  note?: string;
}) {
  const animated = useCountUp(value);
  const up = (delta?.value ?? 0) >= 0;
  return (
    <div className="kpi">
      <div className="kpi-head">
        <span className={`kpi-icon ${tone}`}>{icon}</span>
        <span className="kpi-label">{label}</span>
        {to && <Link to={to} className="kpi-more" aria-label={`Open ${label}`}><MoreHorizontal /></Link>}
      </div>
      <div className="kpi-body">
        <span className="kpi-value">{animated.toLocaleString("en-IN")}</span>
        {delta && (
          <span className={`kpi-chip ${up ? "up" : "down"}`}>{up ? <ArrowUpRight /> : <ArrowDownRight />}{Math.abs(delta.value)}%</span>
        )}
        {(delta?.label || note) && <span className="kpi-note">{delta?.label ?? note}</span>}
      </div>
    </div>
  );
}

export function percentChange(current: number, previous: number) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

/* ---------- Activity bars (hatched highlight) ---------- */

const DAY = new Intl.DateTimeFormat("en-IN", { weekday: "short" });
const DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });

function niceMax(n: number) {
  if (n <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(n)));
  return Math.ceil(n / step) * step;
}

export function ActivityChart({ days }: { days: ActivityDay[] }) {
  const peak = days.reduce((best, d, i) => (d.total > days[best].total ? i : best), days.length - 1);
  const [focus, setFocus] = useState<number | null>(null);
  const shown = focus ?? peak;
  const max = niceMax(Math.max(...days.map(d => d.total), 1));
  const ticks = [max, (max * 3) / 4, max / 2, max / 4, 0];
  const d = days[shown];

  return (
    <div className="activity" onMouseLeave={() => setFocus(null)}>
      <div className="activity-y" aria-hidden="true">{ticks.map(t => <span key={t}>{Number.isInteger(t) ? t : t.toFixed(1)}</span>)}</div>
      <div className="activity-plot">
        <div className="activity-grid" aria-hidden="true">{ticks.map(t => <i key={t} />)}</div>
        <div className="activity-bars" role="list" aria-label="Delivery activity, last 7 days">
          {days.map((day, i) => {
            const date = new Date(`${day.date}T00:00:00`);
            const h = (day.total / max) * 100;
            return (
              <div key={day.date} role="listitem" className={`activity-col ${i === shown ? "on" : ""}`} onMouseEnter={() => setFocus(i)} onFocus={() => setFocus(i)} tabIndex={0}
                aria-label={`${DAY.format(date)} ${DATE.format(date)}: ${day.total} events — ${day.checkIns} check-ins, ${day.milestones} milestones, ${day.reviews} reviews`}>
                <div className="activity-track">
                  {i === shown && (
                    <div className="activity-tip" style={{ bottom: `calc(${Math.max(h, 4)}% + 10px)` }}>
                      <b><i />{d.total} event{d.total === 1 ? "" : "s"}</b>
                      <small>{d.checkIns} check-ins · {d.milestones} milestones · {d.reviews} reviews</small>
                    </div>
                  )}
                  <span className="activity-bar" style={{ height: `${Math.max(h, 3)}%`, animationDelay: `${i * 60}ms` }} />
                </div>
                <span className="activity-x">{DAY.format(date)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- Donut ---------- */

export interface DonutSlice { key: string; label: string; value: number; color: string }

export function Donut({ slices, centerLabel, centerValue }: { slices: DonutSlice[]; centerLabel: string; centerValue?: ReactNode }) {
  const id = useId();
  const [hover, setHover] = useState<string | null>(null);
  const total = slices.reduce((n, s) => n + s.value, 0);
  const r = 70;
  const c = 2 * Math.PI * r;
  const gap = total > 0 && slices.filter(s => s.value > 0).length > 1 ? 7 : 0;
  let offset = 0;
  const active = slices.find(s => s.key === hover);

  return (
    <div className="donut-wrap">
      <div className="donut">
        <svg viewBox="0 0 180 180" role="img" aria-labelledby={`${id}-t`}>
          <title id={`${id}-t`}>{slices.map(s => `${s.label}: ${s.value}`).join(", ")}</title>
          <circle cx="90" cy="90" r={r} fill="none" stroke="var(--chart-muted)" strokeWidth="26" opacity={total ? 0 : 1} />
          {total > 0 && slices.map((s, i) => {
            if (!s.value) return null;
            const len = (s.value / total) * c;
            const dash = Math.max(len - gap, 0.001);
            const el = (
              <circle key={s.key} cx="90" cy="90" r={r} fill="none" stroke={s.color} strokeWidth={hover === s.key ? 30 : 26}
                strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={-offset} transform="rotate(-90 90 90)"
                className="donut-seg" style={{ animationDelay: `${i * 90}ms`, opacity: hover && hover !== s.key ? .45 : 1 }}
                onMouseEnter={() => setHover(s.key)} onMouseLeave={() => setHover(null)} />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="donut-center">
          <strong>{active ? active.value : centerValue ?? total}</strong>
          <small>{active ? active.label : centerLabel}</small>
        </div>
      </div>
      <ul className="donut-legend">
        {slices.map(s => (
          <li key={s.key} onMouseEnter={() => setHover(s.key)} onMouseLeave={() => setHover(null)} className={hover === s.key ? "on" : ""}>
            <i style={{ background: s.color }} />{s.label}<b>{s.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
