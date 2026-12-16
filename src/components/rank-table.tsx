"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { stockHref } from "@/lib/explore";
import type { RadarRow } from "@/lib/snapshot";
import { hasLimitedHistory, type PillarId } from "@/lib/scoring/types";
import { TREND_ICON, type TrendState } from "@/lib/trend";
import { signedPct } from "@/lib/util";
import { useMode } from "./mode";
import { HistoryBadge, rowLink, Term } from "./ui";
import { useWatchlist } from "./lists";
import { Icon } from "./icon";

const PILLAR_COLS: { id: PillarId; label: string; max: number }[] = [
  { id: "value", label: "Value", max: 25 },
  { id: "growth", label: "Growth", max: 25 },
  { id: "quality", label: "Quality", max: 30 },
  { id: "health", label: "Fin. health", max: 20 },
];

export function TrendPill({ state }: { state?: TrendState }) {
  if (!state) return <span className="faint small">—</span>;
  return (
    <span className={`trend-pill trend-${state}`}>
      {TREND_ICON[state]} {state}
    </span>
  );
}

export function Delta({ d }: { d?: number | null }) {
  if (d === null) return <span className="delta tiny faint">new</span>;
  if (d === undefined || d === 0) return <span className="delta faint">–</span>;
  return <span className={`delta num ${d > 0 ? "band-lime" : "band-red"}`}>{d > 0 ? "▲" : "▼"}{Math.abs(d)}</span>;
}

export function RankTable({ rows, startRank = 1, returnTo, onOpen, order }: {
  rows: RadarRow[]; startRank?: number; returnTo?: string; onOpen?: () => void;
  /**
   * While scores are still arriving: the symbols in a fixed order. Each one not loaded yet keeps a placeholder row of
   * the real height, so rows fill in place instead of pushing each other down. Rank numbers wait until all are in.
   */
  order?: string[];
}) {
  const router = useRouter();
  const { mode } = useMode();
  const watchlist = useWatchlist();
  const bySymbol = new Map(rows.map((r) => [r.symbol, r]));
  const go = (href: string) => {
    onOpen?.();
    router.push(href);
  };
  return (
    <div className="ranking-results">
      <div className="scroll-x">
      <table className="rank">
        <thead>
          <tr>
            <th className="rank-no" title="Position in the current sort order">#</th>
            <th>Company</th>
            <th className="score-cell">Score <span className="faint">/100</span></th>
            {PILLAR_COLS.map((c) => (
              <th key={c.id} className="pcol">{c.label}</th>
            ))}
            <th className="trend-col">Price trend</th>
          </tr>
        </thead>
        <tbody>
          {(order ? order.map((s) => bySymbol.get(s) ?? s) : rows).map((r, i) => typeof r === "string" ? (
            // Same cells as a real row, so hidden columns and widths match and nothing reflows when it fills in.
            <tr key={`slot-${r}`} className="rank-placeholder" aria-hidden="true">
              <td className="rank-no" />
              <td className="company-column"><div className="skeleton" /></td>
              <td className="score-cell"><div className="skeleton" /></td>
              {PILLAR_COLS.map((c) => <td key={c.id} className="pcol"><div className="skeleton" /></td>)}
              <td className="trend-col"><div className="skeleton" /></td>
            </tr>
          ) : (
            <tr key={r.symbol} className="click" {...rowLink(stockHref(r.symbol, returnTo), go)}>
              <td className="faint num rank-no">{order ? "" : r.scorable ? startRank + i : "—"}</td>
              <td className="company-column">
                <div className="company-cell">
                <span className="company-avatar" aria-hidden="true">{r.symbol.slice(0, 2)}</span>
                <div className="company-info">
                <div className="company-ticker">
                  <Link className="ticker stock-link" href={stockHref(r.symbol, returnTo)} onNavigate={onOpen} aria-label={`Open ${r.name} (${r.symbol})`} translate="no">
                    <b>{r.symbol}</b>
                  </Link>
                  {r.scorecard === "financials" && <span className="chip f-outline" title="Financials scorecard">F</span>}
                  {r.capexMode && <span className="chip capex-outline" title="Spending more than 2× depreciation">CAPEX</span>}
                  {r.flags.length > 0 && <FlagMark title={r.flags.join("\n")} count={r.flags.length} />}
                </div>
                <div className="company-name" title={r.name} translate="no">{r.name}</div>
                <div className="mobile-trend"><TrendPill state={r.trend} /></div>
                </div>
                <button
                  className="btn watch-action"
                  aria-label={`${watchlist.has(r.symbol) ? "Remove" : "Add"} ${r.symbol} ${watchlist.has(r.symbol) ? "from" : "to"} watchlist`}
                  aria-pressed={watchlist.has(r.symbol)}
                  disabled={!watchlist.ready || watchlist.saving(r.symbol)}
                  title={watchlist.has(r.symbol) ? "Remove from watchlist" : "Add to watchlist"}
                  onClick={() => watchlist.has(r.symbol) ? watchlist.remove(r.symbol) : watchlist.add(r.symbol)}
                >
                  {watchlist.saving(r.symbol) ? <span className="tiny">…</span> : <Icon name="watchlist" size={17} />}
                </button>
                </div>
              </td>
              <td className="score-cell">
                {r.scorable ? (
                  <div className="row" style={{ gap: 8, flexWrap: "nowrap", alignItems: "baseline" }}>
                    <span className={`big-score num score-${r.band}`}>{r.score}</span>
                    <Delta d={r.delta} />
                  </div>
                ) : (
                  <span className="tiny muted">not scored</span>
                )}
                {r.scorable && <HistoryBadge years={r.yearsOfHistory} />}
                {r.scorable && (
                  <div className="mobile-pillars tiny muted num">
                    <span>V {r.pillars.value}</span><span>G {r.pillars.growth}</span>
                    <span>Q {r.pillars.quality}</span><span>H {r.pillars.health}</span>
                  </div>
                )}
              </td>
              {PILLAR_COLS.map((c) => {
                const v = r.pillars[c.id] ?? 0;
                return (
                  <td key={c.id} className="pcol">
                    {r.scorable ? (
                      <>
                        <span className="num">
                          <b>{v}</b>
                          <span className="faint">/{c.max}</span>
                        </span>
                        <div className="bar" style={{ marginTop: 4 }}>
                          <i className="pillar-fill" style={{ width: `${(v / c.max) * 100}%` }} />
                        </div>
                      </>
                    ) : null}
                  </td>
                );
              })}
              <td className="trend-col">
                <TrendPill state={r.trend} />
                <div className="tiny muted num rsline" style={{ marginTop: 3 }}>
                  <span>RS {r.rs !== undefined ? signedPct(r.rs) : "—"}</span><span>Ind {r.ind !== undefined ? signedPct(r.ind) : "—"}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <details className="table-guide">
        <summary>Understanding scores and labels</summary>
      <div className="legend tiny muted">
        <span><i className="sw bg-lime" /> 80+</span>
        <span><i className="sw bg-green" /> 65 to 79</span>
        <span><i className="sw bg-amber" /> 50 to 64</span>
        <span><i className="sw bg-red" /> under 50</span>
        <span><span className="band-red flag-mark"><Icon name="flag" size={13} /></span> red flag caps score</span>
        <span><span className="chip f-outline">F</span> financials scorecard</span>
        <span><span className="chip capex-outline">CAPEX</span> spending &gt;2× depreciation</span>
        {rows.some((r) => r.scorable && hasLimitedHistory(r.yearsOfHistory)) && (
          <span>Scores marked Limited history use just 4 annual reports.</span>
        )}
      </div>
      <p className="tiny faint" style={{ marginTop: 6 }}>
        {mode === "expert" ? (
          <>
            <b>Trend</b> sits beside the score, not inside it: price vs its 200-day average, the average&apos;s slope, and days spent below it over 6 months.{" "}
            <Term id="rs">RS</Term> = 12-month return vs S&amp;P&nbsp;500 (skipping the last month). <Term id="ind">Ind</Term> = industry peers&apos; 6-month return vs S&amp;P&nbsp;500.
          </>
        ) : (
          <>
            The <b>score</b> rates the business. The <b>trend</b> shows what the stock price has been doing. <b>RS</b>: did it beat the overall market this year?{" "}
            <b>Ind</b>: did its industry? ▲/▼ next to a score is the change since last week.
          </>
        )}
      </p>
      </details>
    </div>
  );
}

/** Red flags: the icon, the count when there is more than one, and the count in words for screen readers. */
export function FlagMark({ title, count }: { title?: string; count: number }) {
  return (
    <span className="band-red flag-mark" title={title}>
      <Icon name="flag" size={13} />
      {count > 1 && <span aria-hidden="true">{count}</span>}
      <span className="sr-only">{count === 1 ? "1 red flag" : `${count} red flags`}</span>
    </span>
  );
}
