"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, use, useEffect, useRef, useState } from "react";
import type { LongTermReport } from "@/lib/analyze";
import { LONG_TERM, reportUrl, scoreDelta, useCached, useRecent, useSnapshot } from "@/lib/client";
import { tttRef, TTT_REFERENCE_DATE } from "@/data/ttt-reference";
import { pushRecent } from "@/lib/search";
import { newerTtm } from "@/lib/scoring/metrics";
import { TREND_ICON } from "@/lib/trend";
import { currencyUnit, fmtDate, fmtPrice, fx, money, pct, signedPct } from "@/lib/util";
import { FilingsPanel } from "@/components/filings";
import { DataFreshness, QuoteTime } from "@/components/freshness";
import { AddToLists, usePortfolio, useWatchlist } from "@/components/lists";
import { Explain, Only, useMode } from "@/components/mode";
import { StockNews } from "@/components/news";
import { InteractiveChart } from "@/components/tv-chart";
import { Chips, Disclaimer, ErrorState, LineChart, Loading, ScoreGauge, StableLabel, Term, TrendBadge, Updating } from "@/components/ui";
import { Icon } from "@/components/icon";
import { resultsReturnTo } from "@/lib/explore";
import { formatTimestamp } from "@/lib/freshness";

export default function StockPage({ params }: { params: Promise<{ symbol: string }> }) {
  return <Suspense fallback={<StockSkeleton />}><StockDetail params={params} /></Suspense>;
}

/** The report's first screen at its usual size, so the page doesn't jump when the report arrives. */
function StockSkeleton({ symbol }: { symbol?: string }) {
  return (
    <div className="stack stock-report">
      <div className="skeleton" style={{ height: 20, width: 140 }} aria-hidden="true" />
      <Loading className="sk-stock-heading" label={symbol ? `Loading ${symbol}…` : "Loading the report…"} />
      <div className="skeleton" style={{ height: 51 }} aria-hidden="true" />
      <div className="stock-overview" aria-hidden="true">
        <div className="skeleton sk-overview" />
        <div className="skeleton sk-overview" />
      </div>
      <div className="skeleton" style={{ height: 96 }} aria-hidden="true" />
    </div>
  );
}

function StockDetail({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol: raw } = use(params);
  const searchParams = useSearchParams();
  const returnTo = resultsReturnTo(searchParams.get("from"));
  const symbol = decodeURIComponent(raw).toUpperCase();
  const { mode } = useMode();
  const wl = useWatchlist();
  const pf = usePortfolio();
  const recent = useRecent();
  const { snap, error: snapError } = useSnapshot();
  const [attempt, setAttempt] = useState(0);
  const { data: r, error: err, updating } = useCached<LongTermReport>(reportUrl(symbol), LONG_TERM, attempt);
  const [delta, setDelta] = useState<number>();
  const recorded = useRef<string | undefined>(undefined);
  const [showChecks, setShowChecks] = useState(false);

  useEffect(() => {
    if (!r) return;
    // Only symbols that actually loaded go into the search box's recent list.
    if (recorded.current !== symbol) {
      recorded.current = symbol;
      recent.update((l) => pushRecent(l, symbol));
    }
    setDelta(r.score.scorable ? scoreDelta(symbol, r.score.total) : undefined);
    document.title = `${symbol} · ${r.profile.name} · Stock Scout`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, symbol]);

  if (err && !r) {
    return (
      <div className="stack stock-report">
        <Link href={returnTo} scroll={false} className="back-results"><span aria-hidden="true">←</span> Back to results</Link>
        <h1 translate="no">{symbol}</h1>
        <ErrorState title={`Couldn't load ${symbol} right now.`} detail={err} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }
  if (!r) return <StockSkeleton symbol={symbol} />;

  const weekly = snap?.rows.find((x) => x.symbol === symbol);
  const lastWeek = weekly && typeof weekly.delta === "number" ? weekly.score - weekly.delta : undefined;
  const weekDelta = lastWeek !== undefined && r.score.scorable ? r.score.total - lastWeek : delta;
  const ref = tttRef(symbol);

  const s = r.score;
  const m = r.market;
  const quoted = r.profile.tradingCurrency ?? r.profile.currency;

  return (
    <div className="stack stock-report">
      <Link href={returnTo} scroll={false} className="back-results"><span aria-hidden="true">←</span> Back to results</Link>
      <section className="stock-heading" id="overview">
        <div>
          <div className="eyebrow" translate="no">{r.profile.symbol} <span translate="yes">Company research</span></div>
          <h1 translate="no">{r.profile.name}</h1>
          <p className="muted small">{[r.profile.sector, r.profile.industry].filter(Boolean).join(" · ")}</p>
          <div className="row stock-quote">
            <span className="num quote-price">
              {fmtPrice(m.price)}&nbsp;{quoted}
            </span>
            {m.changePct !== undefined && (
              <span className={`num ${m.changePct >= 0 ? "band-green" : "band-red"}`}>{signedPct(m.changePct, 2)}</span>
            )}
            <QuoteTime market={m} />
            <Updating on={updating} />
          </div>
          <div className="row small muted">
            {m.marketCap !== undefined && <span>Market cap {money(m.marketCap, currencyUnit(quoted).main)}</span>}
            <Chips r={r} />
          </div>
        </div>
        <div className="row stock-actions">
          {/* Rendered before the lists load (disabled), at the width of their longest label, so nothing beside them moves. */}
          <button className={`btn ${wl.has(symbol) ? "" : "primary"}`} aria-pressed={wl.has(symbol)} disabled={!wl.ready || wl.saving(symbol)} onClick={() => (wl.has(symbol) ? wl.remove(symbol) : wl.add(symbol))}>
            <Icon name="watchlist" size={17} />
            <StableLabel current={wl.saving(symbol) ? "Saving…" : wl.has(symbol) ? "✓ Watching" : "+ Watchlist"} all={["+ Watchlist", "✓ Watching", "Saving…"]} />
          </button>
          <button className="btn" aria-pressed={pf.has(symbol)} disabled={!pf.ready || pf.saving(symbol)} onClick={() => (pf.has(symbol) ? pf.remove(symbol) : pf.add(symbol))}>
            <StableLabel current={pf.saving(symbol) ? "Saving…" : pf.has(symbol) ? "✓ In portfolio" : "+ Portfolio"} all={["+ Portfolio", "✓ In portfolio", "Saving…"]} />
          </button>
          <AddToLists symbol={symbol} />
          <Link className="btn" href={`/day?symbol=${encodeURIComponent(symbol)}`}>Day-trading view <Icon name="arrow" size={16} /></Link>
        </div>
      </section>

      <nav className="section-nav" aria-label="Stock report sections">
        <a href="#overview">Overview</a>
        {s.scorable && <a href="#score-breakdown">Score breakdown</a>}
        <a href="#financials">Financials</a>
        <a href="#news">News</a>
        <a href="#sources">Filings &amp; data</a>
      </nav>

      <section className="stock-overview">
        <div className="panel business-panel">
          <div className="eyebrow">The business</div>
          <div className="business-score">
            {s.scorable ? (
              <div style={{ textAlign: "center" }}>
                <ScoreGauge score={s.total} band={s.band} />
                {weekDelta !== undefined && weekDelta !== 0 && (
                  <div className={`small num ${weekDelta > 0 ? "band-green" : "band-red"}`}>
                    {weekDelta > 0 ? "▲" : "▼"} {Math.abs(weekDelta)} since last week
                  </div>
                )}
                {s.cap !== undefined && <div className="tiny band-red">Capped from {s.raw} by red flags</div>}
              </div>
            ) : null}
            <div className="business-summary">
              <h2>{s.scorable ? (mode === "expert" ? "Business score" : "How good is the business?") : "Not scored"}</h2>
              <Explain e={r.summary} />
              <div className="score-context small muted">
                <div>Data retrieved {r.fetchedAt ? formatTimestamp(r.fetchedAt) : "at an unknown time"}.</div>
                {weekly?.scorable && s.scorable && (
                  <div>
                    Weekly ranking: <b>{weekly.score}/100</b> on {fmtDate(snap?.date)}.
                    {weekly.score !== s.total && <> This page scores <b>{s.total}/100</b>; newer data or scoring changes can explain the difference.</>}
                  </div>
                )}
                <a href="#sources">Check dates and sources</a>
              </div>
            </div>
          </div>
        </div>
        <div className="panel price-panel">
          <div className="eyebrow">The market</div>
          <div className="row between" style={{ alignItems: "flex-start" }}>
            <div>
              <h2>{mode === "expert" ? "Trend" : "What is the price doing?"}</h2>
              <TrendBadge t={r.trend} />
            </div>
            {r.trend?.industryProxy && r.trend.industryProxy !== "SPY" && (
              <span className="tiny faint">Industry proxy: {r.trend.industryProxy}</span>
            )}
          </div>
          {r.trend && (
            <>
              <LineChart
                xKey="date"
                data={r.trend.chart}
                height={200}
                series={[
                  { key: "close", color: "var(--text)", label: "Price", width: 2 },
                  { key: "ma50", color: "var(--accent)", label: "50-day avg" },
                  { key: "ma200", color: "var(--amber)", label: "200-day avg", width: 2 },
                ]}
              />
              <Explain e={r.trend.explain} />
            </>
          )}
        </div>
      </section>

      {s.redFlags.length > 0 && (
        <section className="banner risk" aria-label="Red flags">
          <b>Red flags.</b> {mode === "expert" ? `These cap the score at ${s.redFlags.length >= 2 ? 39 : 59}.` : "These problems limit the score, even if the price looks cheap."}
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {s.redFlags.map((f) => (
              <li key={f.id}>
                <b>{f.label}.</b> <span className="muted">{mode === "expert" ? f.explain.expert : f.explain.simple}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(s.notes.length > 0 || r.warnings.length > 0) && (
        <section className="banner warn small" aria-label="Data limitations">
          <b>Before using this score</b>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {[...s.notes, ...r.warnings].map((note) => <li key={note}>{note}</li>)}
          </ul>
        </section>
      )}

      {r.quadrant && (
        <section className="banner info">
          <b>{r.quadrant.title}.</b> {mode === "expert" ? r.quadrant.expert : r.quadrant.simple}
          <div className="tiny muted" style={{ marginTop: 4 }}>
            {mode === "expert" ? "Score rates the business; trend shows the market. They're never blended." : "The score is about the company. The trend is about what other investors are doing. When they disagree, that's worth digging into."}
          </div>
        </section>
      )}

      {ref && s.scorable && (
        <details className="panel small">
          <summary>Compare with The Traveling Trader's model</summary>
          <div className="row between">
            <h2 className="panel-title">{mode === "expert" ? "vs The Traveling Trader" : "What another trader's model says"}</h2>
            <span className="tiny faint">TTT published {new Date(`${TTT_REFERENCE_DATE}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {ref.list === "radar" ? "On the Radar" : "Portfolio holdings"}</span>
          </div>
          <div className="scroll-x">
            <table style={{ marginTop: 6 }}>
              <thead>
                <tr><th></th><th>Score</th><th>Value</th><th>Growth</th><th>Quality</th><th>Fin. health</th><th>Trend</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td>TTT</td>
                  <td className="num"><b>{ref.score}</b></td>
                  <td className="num">{ref.v}/25</td><td className="num">{ref.g}/25</td><td className="num">{ref.q}/30</td><td className="num">{ref.h}/20</td>
                  <td>{TREND_ICON[ref.trend]} {ref.trend}</td>
                </tr>
                <tr>
                  <td translate="no">Stock Scout</td>
                  <td className={`num band-${s.band}`}><b>{s.total}</b></td>
                  {s.pillars.map((p) => <td key={p.id} className="num">{Math.round(p.points)}/{p.maxPoints}</td>)}
                  <td>{r.trend ? `${TREND_ICON[r.trend.state]} ${r.trend.state}` : "—"}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="tiny muted" style={{ marginTop: 6, marginBottom: 0 }}>
            {mode === "expert"
              ? <>Same 4 pillars, independently set thresholds (TTT doesn&apos;t publish theirs). Gaps of a few points per pillar are expected; <code translate="no">npm run calibrate</code> measures them across all 42 published names.</>
              : "Both use the same 4 questions, but each decides its own pass marks, so a few points of difference is normal. If they disagree a lot, look at which pillar differs and read why."}
          </p>
        </details>
      )}

      {s.scorable && (
        <section id="score-breakdown">
          <div className="row between" style={{ marginBottom: 12 }}>
            <h2 style={{ marginBottom: 0 }}>Score breakdown</h2>
            <button className="btn" aria-expanded={showChecks} onClick={() => setShowChecks((v) => !v)}>
              <StableLabel current={showChecks ? "Collapse all checks" : "Show all checks"} all={["Show all checks", "Collapse all checks"]} />
            </button>
          </div>
        <section className="grid pillar-grid">
          {s.pillars.map((p) => (
            <div className="panel pillar-panel" key={p.id}>
              <div className="row between">
                <h3 className="panel-title">{p.label}</h3>
                <span className="num pillar-total">
                  {fx(p.points, 1)} / {p.maxPoints}
                </span>
              </div>
              <p className="muted small">{mode === "expert" ? p.question : p.simpleQuestion}</p>
              <div className="bar" style={{ marginBottom: 6 }}>
                <i className="pillar-fill" style={{ width: `${(p.points / p.maxPoints) * 100}%` }} />
              </div>
              <details key={`${p.id}-${showChecks}`} open={showChecks}>
                <summary>View {p.checks.length} {p.checks.length === 1 ? "check" : "checks"}</summary>
                {p.checks.map((c) => (
                <div key={c.id} className={`check ${c.score === undefined ? "skipped" : ""}`}>
                  <div className="head">
                    <div>
                      <b>{c.label}</b> <span className="num muted small">{c.display}</span>
                    </div>
                    <span className="pts">{c.score === undefined ? "skipped" : `${fx(c.points, 1)}/${fx(c.maxPoints, 1)}`}</span>
                  </div>
                  {c.score !== undefined && (
                    <div className="bar" style={{ height: 4, margin: "6px 0" }}>
                      <i className="pillar-fill" style={{ width: `${c.score * 100}%` }} />
                    </div>
                  )}
                  <Explain e={c.explain} className="small" />
                  <Only mode="expert">
                    <div className="tiny faint">Scale: {c.rule}</div>
                  </Only>
                </div>
                ))}
              </details>
            </div>
          ))}
        </section>
        </section>
      )}

      <InteractiveChart symbol={r.profile.symbol} />

      <section id="news"><StockNews symbol={r.profile.symbol} /></section>

      <section className="panel" id="financials">
        <details open={mode === "expert"}>
          <summary style={{ cursor: "pointer" }}>
            <h2 style={{ display: "inline" }}>Financial history</h2>{" "}
            <span className="small muted">{mode === "beginner" ? "(the raw numbers behind the score)" : ""}</span>
          </summary>
          <FinancialTable r={r} />
        </details>
      </section>

      <section className="grid two" id="sources" aria-labelledby="sources-title">
        <h2 className="sr-only" id="sources-title">Filings and data</h2>
        <FilingsPanel symbol={r.profile.symbol} />
        <DataFreshness r={r} snap={snap} snapError={snapError} />
      </section>

      <section className="panel small">
        <h2>What this score is not</h2>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18 }}>
          <li>This is not a buy or sell signal. {mode === "expert" ? "Use it as a starting point for your own research." : "Use it to decide what to research, not what to trade."}</li>
          <li>A strong score does not mean low risk. {mode === "expert" ? "META fell about 75% from its 2021 peak to its 2022 low despite strong fundamentals." : "Even companies with strong finances can lose much of their share value. Facebook's owner lost about three-quarters of its value in 2022."}</li>
          <li>This is not a forecast. {mode === "expert" ? "Forward-looking checks rely on analyst estimates, which can be wrong." : "Some checks use analysts' estimates of future earnings. Those estimates can be wrong."}</li>
        </ul>
        <Disclaimer />
      </section>
    </div>
  );
}

function FinancialTable({ r }: { r: LongTermReport }) {
  const rows = [...r.annual].slice(-10);
  // Same rule as the score: a TTM that ends with the last fiscal year would only repeat that column.
  const ttm = newerTtm(r.annual.at(-1), r.ttm);
  const cur = r.profile.currency;
  const quoted = r.profile.tradingCurrency ?? cur;
  const unit = currencyUnit(quoted);
  const cols: { label: string; term?: Parameters<typeof Term>[0]["id"]; get: (x: (typeof rows)[number]) => string }[] = [
    { label: "Revenue", get: (x) => money(x.revenue, cur) },
    { label: "Operating income", get: (x) => money(x.operatingIncome, cur) },
    { label: "Op. margin", term: "margin", get: (x) => (x.revenue && x.operatingIncome !== undefined ? pct(x.operatingIncome / x.revenue) : "—") },
    { label: "Net income", get: (x) => money(x.netIncome, cur) },
    { label: "EPS", term: "eps", get: (x) => fx(x.eps, 2) },
    { label: "Free cash flow", term: "fcf", get: (x) => money(x.freeCashFlow, cur) },
    { label: "Capex", get: (x) => money(x.capex, cur) },
    { label: "Depreciation", get: (x) => money(x.da, cur) },
    { label: "Debt", get: (x) => money(x.totalDebt, cur) },
    { label: "Equity", get: (x) => money(x.equity, cur) },
    { label: "Diluted shares", get: (x) => (x.dilutedShares ? `${Math.round(x.dilutedShares / 1e6).toLocaleString("en-US")}M` : "—") },
    { label: "Source", get: (x) => x.sources.join("+") },
  ];
  return (
    <div className="scroll-x" style={{ marginTop: 10 }}>
      <table>
        <thead>
          <tr>
            <th>Fiscal year</th>
            {rows.map((x) => (
              <th key={x.fy} className="num">{x.fy}</th>
            ))}
            {ttm && <th className="num">TTM</th>}
          </tr>
        </thead>
        <tbody>
          {cols.map((c) => (
            <tr key={c.label}>
              <td>{c.term ? <Term id={c.term}>{c.label}</Term> : c.label}</td>
              {rows.map((x) => (
                <td key={x.fy} className="num">{c.get(x)}</td>
              ))}
              {ttm && <td className="num">{c.label === "Debt" || c.label === "Equity" ? "—" : c.get(ttm)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {quoted !== cur && (
        <p className="tiny muted" style={{ marginTop: 6 }}>
          Reported in {cur}. The share price is quoted in {quoted}
          {unit.perMain > 1 && ` (hundredths of a ${unit.main})`}. Checks that compare the price with these figures convert
          it to {cur} first{unit.main !== cur && ", at the exchange rate of the day"}.
        </p>
      )}
    </div>
  );
}
