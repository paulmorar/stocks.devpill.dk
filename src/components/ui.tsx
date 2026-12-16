"use client";

import Link from "next/link";
import { useId, useRef, type MouseEvent, type ReactNode } from "react";
import { GLOSSARY } from "@/lib/glossary";
import type { LongTermReport } from "@/lib/analyze";
import { hasLimitedHistory, type Band, type PillarResult } from "@/lib/scoring/types";
import { TREND_ICON, type TrendResult } from "@/lib/trend";
import { fmtDate, fmtPrice, signedPct } from "@/lib/util";
import { useMode } from "./mode";
import { stockHref } from "@/lib/explore";
import { Icon, type IconName } from "./icon";

export function Term({ id, children }: { id: keyof typeof GLOSSARY; children?: ReactNode }) {
  const g = GLOSSARY[id];
  const { mode } = useMode();
  const tipId = useId();
  const tip = useRef<HTMLSpanElement>(null);
  if (!g) return <>{children}</>;
  return (
    <span onKeyDown={(e) => {
      if (e.key === "Escape") tip.current?.hidePopover();
    }}>
      <button type="button" className="term" popoverTarget={tipId} aria-label={`Explain ${g.term}`}>
        {children ?? g.term}
      </button>
      <span ref={tip} className="term-popover" id={tipId} popover="auto">
        <b>{g.term}</b>
        <br />
        {mode === "expert" ? g.expert : g.simple}
      </span>
    </span>
  );
}

export function ScoreGauge({ score, band, size = 136 }: { score: number; band: Band; size?: number }) {
  const color = `var(--${band})`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className="score-gauge" role="img" aria-label={`Score ${score} out of 100`}>
      <circle cx="60" cy="60" r="51" stroke="var(--panel-2)" strokeWidth="6" fill="none" />
      <circle cx="60" cy="60" r="51" stroke={color} strokeWidth="6" fill="none"
        pathLength="100" strokeDasharray={`${score} 100`} strokeLinecap="round" transform="rotate(-90 60 60)" />
      <text x="60" y="61" textAnchor="middle" fontSize="34" fontWeight="650" fill="var(--text)" className="num">
        {score}
      </text>
      <text x="60" y="80" textAnchor="middle" fontSize="10" fill="var(--muted)">
        out of 100
      </text>
    </svg>
  );
}

export function PillarBars({ pillars, band }: { pillars: PillarResult[]; band: Band }) {
  const { mode } = useMode();
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {pillars.map((p) => (
        <div className="pillar-mini" key={p.id} title={mode === "expert" ? p.question : p.simpleQuestion}>
          <span>{p.label === "Financial Health" ? "Health" : p.label}</span>
          <div className="bar">
            <i className={`bg-${band}`} style={{ width: `${(p.points / p.maxPoints) * 100}%` }} />
          </div>
          <span className="num" style={{ textAlign: "right" }}>
            {Math.round(p.points)}/{p.maxPoints}
          </span>
        </div>
      ))}
    </div>
  );
}

export function TrendBadge({ t, compact = false }: { t?: TrendResult; compact?: boolean }) {
  if (!t) return <span className="faint small">No trend</span>;
  return (
    <div>
      <span className={`trend trend-${t.state}`}>{TREND_ICON[t.state]} {t.state}</span>
      <div className="tiny muted num rsline">
        <span>{compact ? "RS" : <Term id="rs">RS</Term>} {t.rs !== undefined ? signedPct(t.rs) : "—"}</span>
        {!compact || t.ind !== undefined ? (
          <span>{compact ? "Ind" : <Term id="ind">Ind</Term>} {t.ind !== undefined ? signedPct(t.ind) : "—"}</span>
        ) : null}
      </div>
    </div>
  );
}

export function HistoryBadge({ years }: { years?: number }) {
  if (!hasLimitedHistory(years)) return null;
  return (
    <span className="chip" title={`Only ${years} annual reports are available, so this provisional score is an early estimate. It skips checks that need more history.`}>
      Limited history: {years}&nbsp;years
    </span>
  );
}

export function Chips({ r }: { r: LongTermReport }) {
  return (
    <div className="row" style={{ gap: 4 }}>
      {r.score.scorecard === "financials" && <span className="chip f" title="Scored on the financials scorecard">F</span>}
      {r.score.capexMode && <span className="chip capex" title="Spending more than 2× depreciation">CAPEX</span>}
      {r.score.scorable && <HistoryBadge years={r.score.yearsOfHistory} />}
      {r.score.redFlags.length > 0 && (
        <span className="chip flag" title={r.score.redFlags.map((f) => f.label).join("\n")}>
          <Icon name="flag" size={12} />
          <span aria-hidden="true">{r.score.redFlags.length}</span>
          <span className="sr-only">{r.score.redFlags.length === 1 ? "1 red flag" : `${r.score.redFlags.length} red flags`}</span>
        </span>
      )}
    </div>
  );
}

export function ScoreCardMini({ r, delta, returnTo, onOpen }: { r: LongTermReport; delta?: number; returnTo?: string; onOpen?: () => void }) {
  const s = r.score;
  return (
    <Link href={stockHref(r.profile.symbol, returnTo)} className="card" onNavigate={onOpen}>
      <div className="top">
        <div translate="no">
          <div style={{ fontWeight: 700 }}>{r.profile.symbol}</div>
          <div className="name">{r.profile.name}</div>
        </div>
        <Chips r={r} />
      </div>
      <div className="row between" style={{ margin: "10px 0" }}>
        {s.scorable ? (
          <div className="row" style={{ alignItems: "baseline", gap: 6 }}>
            <span className={`score num band-${s.band}`}>{s.total}</span>
            {delta !== undefined && delta !== 0 && (
              <span className={`small num ${delta > 0 ? "band-green" : "band-red"}`} title="Change since you last looked">
                {delta > 0 ? "▲" : "▼"} {Math.abs(delta)}
              </span>
            )}
          </div>
        ) : (
          <span className="small muted">Not scored</span>
        )}
        <TrendBadge t={r.trend} compact />
      </div>
      {s.scorable ? <PillarBars pillars={s.pillars} band={s.band} /> : <p className="tiny muted">{s.notScoredReason}</p>}
    </Link>
  );
}

export function SkeletonCard() {
  return <div className="skeleton sk-card" aria-hidden="true" />;
}

/** Placeholder while content loads. Screen readers hear the label instead of silence. */
export function Loading({ height, className, label = "Loading…" }: { height?: number; className?: string; label?: string }) {
  return (
    <div className={className ? `skeleton ${className}` : "skeleton"} style={height ? { height } : undefined} role="status">
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** A failed load in plain words, with a way to try again. */
export function ErrorState({ title, detail, onRetry, children }: { title: string; detail?: string; onRetry?: () => void; children?: ReactNode }) {
  return (
    <div className="error-state" role="alert">
      <Icon name="info" size={20} />
      <div>
        <p className="error-title">{title}</p>
        {detail && <p className="small muted">{detail}</p>}
        {(onRetry || children) && (
          <div className="row">
            {onRetry && <button className="btn" onClick={onRetry}>Try again</button>}
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ title, icon = "search", children }: { title: string; icon?: IconName; children: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon name={icon} size={26} /></span>
      <h3>{title}</h3>
      <div className="muted">{children}</div>
    </div>
  );
}

/**
 * Marks cached data on screen while a newer copy loads in the background. Its space is always reserved, so the
 * page doesn't move when a refresh starts or ends; screen readers hear it only while it shows.
 */
export function Updating({ on, children = "Updating…" }: { on: boolean; children?: ReactNode }) {
  return (
    <span className="updating tiny faint" role="status" data-on={on || undefined}>
      {on ? children : <span aria-hidden="true">{children}</span>}
    </span>
  );
}

/** Keeps a button as wide as its longest label, so it doesn't resize when the label changes. */
export function StableLabel({ current, all }: { current: string; all: string[] }) {
  return (
    <span className="stable-label">
      {all.map((l) => (
        <span key={l} className={l === current ? undefined : "stable-hidden"} aria-hidden={l === current ? undefined : true}>{l}</span>
      ))}
    </span>
  );
}

/**
 * Props that make a whole table row open its link, as a mouse shortcut beside the row's real link. Clicks on the
 * row's own links and buttons are left to them; Cmd, Ctrl or Shift-click and a middle click open a new tab.
 */
export function rowLink(href: string, open: (href: string) => void) {
  const onClick = (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest("a, button")) return;
    if (e.button === 1 || e.metaKey || e.ctrlKey || e.shiftKey) window.open(href, "_blank", "noopener");
    else if (e.button === 0) open(href);
  };
  return { onClick, onAuxClick: onClick };
}

/** Small SVG line chart. Series share one y-axis. */
export function LineChart({
  data, series, height = 220, xKey,
}: {
  data: Record<string, unknown>[];
  series: { key: string; color: string; label: string; width?: number; dash?: string }[];
  height?: number;
  xKey: string;
}) {
  const W = 760;
  const H = height;
  const pad = { t: 10, b: 4 };
  const vals = data.flatMap((d) => series.map((s) => d[s.key])).filter((v): v is number => typeof v === "number");
  if (data.length < 2 || !vals.length) return <p className="muted small">Not enough data to chart.</p>;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i: number) => (i / (data.length - 1)) * W;
  const y = (v: number) => pad.t + (1 - (v - min) / span) * (H - pad.t - pad.b);
  const ticks = [min, min + span / 2, max];
  // Whole numbers only when the range is wide; a narrow intraday range of a large price would round to uneven labels.
  const tickLabels = ticks.map((t) => fmtPrice(t, t >= 100 && span >= 20 ? 0 : 2));
  // Daily charts are keyed by calendar day. Intraday ones by timestamp: the time in the viewer's own zone, since the
  // session date sits above the chart.
  const axis = (v: unknown) => (typeof v !== "string" ? "" : v.includes("T")
    ? new Date(v).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" })
    : fmtDate(v));
  const first = axis(data[0]?.[xKey]);
  const lastLabel = axis(data.at(-1)?.[xKey]);
  return (
    <div>
      {/* The plot scales with its panel; the axis labels are page text, so they keep their size at every width. */}
      <div className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Price chart">
          {ticks.map((t, i) => (
            <line key={i} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {series.map((s) => {
            let d = "";
            data.forEach((row, i) => {
              const v = row[s.key];
              if (typeof v !== "number") return;
              d += `${d ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
            });
            return <path key={s.key} d={d} fill="none" stroke={s.color} strokeWidth={s.width ?? 1.6} strokeDasharray={s.dash} vectorEffect="non-scaling-stroke" />;
          })}
        </svg>
        <div className="chart-y" aria-hidden="true">
          <span className="chart-y-size">{tickLabels.reduce((a, b) => (b.length > a.length ? b : a))}</span>
          {ticks.map((t, i) => (
            <span key={i} style={{ top: `${(y(t) / H) * 100}%` }}>{tickLabels[i]}</span>
          ))}
        </div>
        <div className="chart-x" aria-hidden="true">
          <span>{first}</span>
          <span>{lastLabel}</span>
        </div>
      </div>
      <div className="row tiny muted" style={{ gap: 14 }}>
        {series.map((s) => (
          <span key={s.key} className="row" style={{ gap: 5 }}>
            <i style={{ width: 14, height: 2, background: s.color, display: "inline-block" }} /> {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Disclaimer() {
  return (
    <p className="tiny faint">
      This is an educational tool, not investment advice. A score can help you choose what to research.
      It is not a buy or sell signal, a risk rating, or a forecast.
    </p>
  );
}
