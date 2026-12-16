"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { DAY_TRADING, LONG_TERM, shortUrl, useCached, useMany } from "@/lib/client";
import type { Setup, ShortTermResult } from "@/lib/shortterm";
import { positionSize } from "@/lib/shortterm";
import { fmtDate, fmtPrice, fx, money, pct, signedPct } from "@/lib/util";
import { useWatchlist } from "@/components/lists";
import { Explain, Only, useMode } from "@/components/mode";
import { EmptyState, ErrorState, LineChart, Loading, rowLink, Term, Updating } from "@/components/ui";

type Meta = { demo: boolean; fmp?: boolean; demoSymbols: string[] };
const NO_META: Meta = { demo: false, fmp: false, demoSymbols: [] };
const LISTS = [
  { id: "most_actives", label: "Most active" },
  { id: "day_gainers", label: "Top gainers" },
  { id: "day_losers", label: "Top losers" },
  { id: "small_cap_gainers", label: "Small-cap gainers" },
  { id: "watchlist", label: "My watchlist" },
] as const;

export default function DayPage() {
  // One <title>, outside Suspense so the server HTML has it; the open stock names it once the page runs.
  const [title, setTitle] = useState("Day trading · Stock Scout");
  return (
    <>
      <title>{title}</title>
      <Suspense fallback={<DaySkeleton />}>
        <Day onTitle={setTitle} />
      </Suspense>
    </>
  );
}

/** The page's blocks at their usual size, so nothing moves when the scanner fills in. */
function DaySkeleton() {
  return (
    <div className="stack">
      <Loading className="sk-heading" label="Loading day trading…" />
      <div className="skeleton sk-banner" aria-hidden="true" />
      <div className="skeleton sk-scanner" aria-hidden="true" />
    </div>
  );
}

/** Placeholder rows while the list of stocks loads. */
const LOADING_SLOTS = Array.from({ length: 8 }, (_, i) => `loading-${i}`);

function Day({ onTitle }: { onTitle: (title: string) => void }) {
  const { mode } = useMode();
  const params = useSearchParams();
  const router = useRouter();
  const selected = params.get("symbol")?.toUpperCase();
  const wl = useWatchlist();
  const metaQ = useCached<Meta>("/api/meta", LONG_TERM);
  const meta = metaQ.data ?? (metaQ.error ? NO_META : undefined);
  // The list, the filter and the open stock live in the address, so a reload or a shared link shows the same view.
  const tab = LISTS.find((l) => l.id === params.get("list"))?.id ?? "most_actives";
  const urlSetups = params.get("setups") === "long";
  const dayHref = (change: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(change)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    return next.size ? `/day?${next}` : "/day";
  };
  const setTab = (id: (typeof LISTS)[number]["id"]) => window.history.replaceState(null, "", dayHref({ list: id === "most_actives" ? undefined : id }));
  // The checkbox answers at once; the address catches up in a transition, and Back or Forward reset it from the address.
  const [onlySetups, setOnly] = useState(urlSetups);
  const [seenSetups, setSeenSetups] = useState(urlSetups);
  if (urlSetups !== seenSetups) {
    setSeenSetups(urlSetups);
    setOnly(urlSetups);
  }
  const setOnlySetups = (on: boolean) => {
    setOnly(on);
    window.history.replaceState(null, "", dayHref({ setups: on ? "long" : undefined }));
  };
  const [refresh, setRefresh] = useState(0);
  const scanner = useRef<HTMLHeadingElement>(null);
  useEffect(() => onTitle(selected ? `${selected} · Day trading · Stock Scout` : "Day trading · Stock Scout"), [onTitle, selected]);
  const listQ = useCached<{ symbol: string }[]>(tab === "watchlist" ? undefined : `/api/screen?id=${tab}&count=25`, DAY_TRADING, refresh);
  const hits = useMemo(() => listQ.data?.map((x) => x.symbol) ?? [], [listQ.data]);

  const symbols = useMemo(() => {
    if (!meta) return [];
    if (meta.demo) return meta.demoSymbols;
    return tab === "watchlist" ? wl.list : hits;
  }, [meta, tab, wl.list, hits]);

  const { data, errors, pending, updating } = useMany<ShortTermResult>(symbols, shortUrl, DAY_TRADING, 4, refresh);
  const keep = (r: ShortTermResult) => !onlySetups || r.setups.some((s) => s.bias === "long");
  const listLoading = !meta || (tab !== "watchlist" && !meta.demo && !listQ.data && !listQ.error);
  const scoring = symbols.some((s) => !data[s] && !errors[s]);
  // While answers arrive, rows keep the list's order and fill in place; the activity order applies once all are in.
  const slots: (ShortTermResult | string)[] = listLoading
    ? LOADING_SLOTS
    : scoring
      ? symbols.flatMap<ShortTermResult | string>((s) => (data[s] ? (keep(data[s]!) ? [data[s]!] : []) : [s]))
      : symbols.map((s) => data[s]).filter((r): r is ShortTermResult => !!r && keep(r)).sort((a, b) => b.activity - a.activity);
  const empty = onlySetups && symbols.length ? "no-setups" : tab === "watchlist" && !meta?.demo ? "watchlist" : "list";

  return (
    <div className="stack">
      <section className="page-heading">
        <div>
          <h1>Day trading</h1>
          <p className="muted">Stocks moving today, the patterns they show, and how many shares a stop-loss allows. Prices are delayed.</p>
        </div>
      </section>
      <section className="banner risk small">
        <Only mode="beginner">
          <b>Read this first.</b> Day trading means buying and selling within hours. Most people who try it lose money, mostly to fast moves and
          their own emotions. Never trade money you can&apos;t afford to lose, always decide your exit (<Term id="stop">stop-loss</Term>) before you buy,
          and risk only a small slice of your account, often 1%, on any one trade. The &ldquo;setups&rdquo; below are patterns, not predictions.
        </Only>
        <Only mode="expert">
          <b>Short-term signals only.</b> Pattern detection on delayed Yahoo data (5-min bars, typically ~15 min delay) — fine for screening, not for
          execution. Kept separate from the long-term score by design. Size from the stop, not from conviction.
        </Only>
      </section>

      {selected && (
        <Detail
          symbol={selected}
          onClose={() => {
            router.push(dayHref({ symbol: undefined }), { scroll: false });
            scanner.current?.focus();
          }}
        />
      )}

      <section className="panel">
        <div className="row between">
          <h2 className="panel-title" ref={scanner} tabIndex={-1}>{mode === "expert" ? "Scanner" : "What's moving today"}</h2>
          <div className="row small">
            <Updating on={updating > 0 || listQ.updating} />
            <label className="toggle">
              <input type="checkbox" checked={onlySetups} onChange={(e) => setOnlySetups(e.target.checked)} /> Only with a long setup
            </label>
            <button className="btn" onClick={() => setRefresh((n) => n + 1)}>Refresh</button>
          </div>
        </div>
        {!meta?.demo && (
          <div className="tabs" style={{ margin: "12px 0" }}>
            {LISTS.map((l) => (
              <button key={l.id} className={tab === l.id ? "on" : ""} aria-pressed={tab === l.id} onClick={() => setTab(l.id)}>
                {l.label}
              </button>
            ))}
          </div>
        )}
        <Only mode="beginner">
          <p className="small muted">
            Sorted by how &ldquo;in play&rdquo; each stock is: moving a lot, on lots of trading. Tap a row for the full picture and an explanation.
          </p>
        </Only>
        {slots.length > 0 ? (
        <div className="scroll-x">
          <table className="scanner">
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Last</th>
                <th>Change</th>
                <th><Term id="gap">Gap</Term></th>
                <th><Term id="rvol">RVOL</Term></th>
                <th><Term id="rsi">RSI</Term></th>
                <th><Term id="vwap">vs VWAP</Term></th>
                <th style={{ textAlign: "left" }}>Setups</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((r) => typeof r === "string" ? (
                <tr key={`slot-${r}`} className="scanner-placeholder" aria-hidden="true"><td colSpan={8}><div className="skeleton" /></td></tr>
              ) : (
                <tr key={r.symbol} className="click" {...rowLink(dayHref({ symbol: r.symbol }), (href) => router.push(href))}>
                  <td><Link className="symbol-link" href={dayHref({ symbol: r.symbol })} aria-label={`Open ${r.symbol} day-trading details`} translate="no">{r.symbol}</Link></td>
                  <td className="num">{fmtPrice(r.last)}</td>
                  <td className={`num ${r.changePct >= 0 ? "band-green" : "band-red"}`}>{signedPct(r.changePct, 1)}</td>
                  <td className="num">{r.gapPct !== undefined ? signedPct(r.gapPct, 1) : "—"}</td>
                  <td className={`num ${(r.rvol ?? 0) >= 2 ? "band-lime" : ""}`}>{r.rvol !== undefined ? `${fx(r.rvol, 1)}×` : "—"}</td>
                  <td className={`num ${(r.rsi ?? 50) >= 70 || (r.rsi ?? 50) <= 30 ? "band-amber" : ""}`}>{fx(r.rsi, 0)}</td>
                  <td className={`num ${r.vwap ? (r.last > r.vwap ? "band-green" : "band-red") : ""}`}>
                    {r.vwap ? signedPct(r.last / r.vwap - 1, 1) : "—"}
                  </td>
                  <td style={{ textAlign: "left" }}>
                    <div className="row" style={{ gap: 4 }}>
                      {r.setups.map((s) => (
                        <span key={s.id} className={`chip bias-${s.bias}`}>
                          {s.label}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        ) : listQ.error && !listQ.data && tab !== "watchlist" ? (
          <ErrorState title="Couldn't load this list." detail={listQ.error} onRetry={() => setRefresh((n) => n + 1)} />
        ) : empty === "no-setups" ? (
            <EmptyState icon="day" title="No long setups right now">
              <p>None of these stocks shows a long setup at the moment. Not trading is a valid choice.</p>
              <button className="btn" onClick={() => setOnlySetups(false)}>Show all stocks</button>
            </EmptyState>
          ) : empty === "watchlist" ? (
            <EmptyState icon="day" title="Your watchlist is empty">
              <p>Add stocks from search or from a ranking row, then scan them here.</p>
              <button className="btn primary" onClick={() => document.getElementById("stock-search")?.focus()}>Find a company</button>
            </EmptyState>
          ) : (
            <EmptyState icon="day" title="Nothing to show yet">
              <p>This list has no stocks right now. Try another list or refresh.</p>
              <button className="btn" onClick={() => setRefresh((n) => n + 1)}>Refresh</button>
            </EmptyState>
          )}
        {(listLoading || pending > 0) && <p className="sr-only" role="status">Loading the scanner…</p>}
        {Object.keys(errors).length > 0 && (
          <p className="tiny faint">
            {Object.keys(errors).length === 1 ? "1 symbol" : `${Object.keys(errors).length} symbols`} failed to load.{" "}
            <button className="linkish" onClick={() => setRefresh((n) => n + 1)}>Try again</button>
          </p>
        )}
      </section>
    </div>
  );
}

function Detail({ symbol, onClose }: { symbol: string; onClose: () => void }) {
  const { mode } = useMode();
  const [attempt, setAttempt] = useState(0);
  const { data: r, error: err, updating } = useCached<ShortTermResult>(shortUrl(symbol), DAY_TRADING, attempt);
  const heading = useRef<HTMLHeadingElement>(null);
  const loaded = !!r;
  // Keyboard and screen-reader users land on the details they just opened.
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded, symbol]);
  const filled = useRef<string | undefined>(undefined);
  const [calc, setCalc] = useState<{ entry: string; stop: string }>({ entry: "", stop: "" });
  const [account, setAccount] = useState("10000");
  const [riskPct, setRiskPct] = useState("1");

  useEffect(() => {
    try {
      setAccount(localStorage.getItem("scout:account") ?? "10000");
      setRiskPct(localStorage.getItem("scout:risk") ?? "1");
    } catch {}
  }, []);
  // Suggest an entry and a stop once per stock: a background refresh must not overwrite what was typed.
  useEffect(() => {
    if (!r || filled.current === symbol) return;
    filled.current = symbol;
    const first = r.setups.find((s) => s.entry && s.stop);
    setCalc(first ? { entry: fx(first.entry, 2), stop: fx(first.stop, 2) } : { entry: fx(r.last, 2), stop: r.atr ? fx(r.last - r.atr, 2) : "" });
  }, [r, symbol]);

  const size = positionSize(Number(account), Number(riskPct) / 100, Number(calc.entry), Number(calc.stop));
  const saveAcc = (v: string) => {
    setAccount(v);
    try {
      localStorage.setItem("scout:account", v);
    } catch {}
  };
  const saveRisk = (v: string) => {
    setRiskPct(v);
    try {
      localStorage.setItem("scout:risk", v);
    } catch {}
  };

  if (err && !r) {
    return (
      <ErrorState title={`Couldn't load ${symbol} right now.`} detail={err} onRetry={() => setAttempt((n) => n + 1)}>
        <button className="btn" onClick={onClose}>Close</button>
      </ErrorState>
    );
  }
  if (!r) return <DetailSkeleton symbol={symbol} />;

  return (
    <section className="panel stack">
      <div className="row between">
        <div>
          <h2 className="panel-title" ref={heading} tabIndex={-1}>
            <span translate="no">{symbol}</span> <span className="num">{fmtPrice(r.last)}</span>{" "}
            <span className={`num ${r.changePct >= 0 ? "band-green" : "band-red"}`}>{signedPct(r.changePct, 2)}</span>
          </h2>
          <div className="row tiny faint" style={{ gap: "2px 12px" }}>
            <span>Session {fmtDate(r.sessionDate)}</span>
            <span>Prior close {fmtPrice(r.prevClose)} <Updating on={updating} /></span>
          </div>
        </div>
        <div className="row">
          <Link className="btn" href={`/stock/${encodeURIComponent(symbol)}`}>Long-term score</Link>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
      {r.warnings.map((w) => (
        <div key={w} className="banner warn small">{w}</div>
      ))}

      {r.intraday.length > 1 && (
        <LineChart
          xKey="time"
          data={r.intraday}
          height={200}
          series={[
            { key: "close", color: "var(--text)", label: "Price (5-min)", width: 1.5 },
            { key: "vwap", color: "var(--accent)", label: "VWAP", dash: "4 3" },
          ]}
        />
      )}

      <div className="grid two">
        <div>
          <h3>{mode === "expert" ? "Setups" : "Patterns spotted"}</h3>
          {r.setups.length === 0 && <p className="muted small">{mode === "expert" ? "No setup conditions met." : "Nothing stands out right now. Not trading is a valid choice."}</p>}
          <div className="stack">
            {r.setups.map((s) => (
              <SetupCard key={s.id} s={s} onUse={() => s.entry && s.stop && setCalc({ entry: fx(s.entry, 2), stop: fx(s.stop, 2) })} />
            ))}
          </div>
        </div>
        <div>
          <h3>{mode === "expert" ? "Indicators" : "The readings, explained"}</h3>
          {r.indicators.map((i) => (
            <div key={i.id} className="check">
              <div className="head">
                <b>{i.label}</b>
                <span className={`num ${i.tone === "good" ? "band-green" : i.tone === "bad" ? "band-red" : i.tone === "warn" ? "band-amber" : ""}`}>{i.display}</span>
              </div>
              <Explain e={i.explain} className="small" />
            </div>
          ))}
        </div>
      </div>

      <div className="panel" style={{ background: "var(--panel-2)" }}>
        <h3>Position size calculator</h3>
        <p className="small muted">
          {mode === "expert"
            ? "Shares = (account × risk %) ÷ (entry − stop)."
            : "Decide how much you're willing to lose if you're wrong, and where you'll get out. This tells you how many shares that allows."}
        </p>
        <div className="row small">
          <label>Account <input name="account" autoComplete="off" inputMode="decimal" value={account} onChange={(e) => saveAcc(e.target.value)} style={{ width: 110 }} /></label>
          <label>Risk % <input name="risk" autoComplete="off" inputMode="decimal" value={riskPct} onChange={(e) => saveRisk(e.target.value)} style={{ width: 60 }} /></label>
          <label>Entry <input name="entry" autoComplete="off" inputMode="decimal" value={calc.entry} onChange={(e) => setCalc({ ...calc, entry: e.target.value })} style={{ width: 90 }} /></label>
          <label>Stop <input name="stop" autoComplete="off" inputMode="decimal" value={calc.stop} onChange={(e) => setCalc({ ...calc, stop: e.target.value })} style={{ width: 90 }} /></label>
        </div>
        {size ? (
          <p style={{ marginTop: 10 }}>
            <b className="num">{size.shares.toLocaleString("en-US")} {size.shares === 1 ? "share" : "shares"}</b> ({money(size.positionValue)}, {pct(size.pctOfAccount, 0)} of account). If the stop is hit you lose about{" "}
            <b className="num">{money(size.shares * size.perShare)}</b>.
            {size.pctOfAccount > 1 && <span className="band-amber"> That&apos;s more than your whole account, so it would need margin (borrowed money). Widen nothing; reduce risk instead.</span>}
            {r.atr && size.perShare < r.atr * 0.5 && (
              <span className="band-amber"> Your stop is tighter than half a normal day&apos;s move ({fx(r.atr, 2)}), so noise may knock you out.</span>
            )}
          </p>
        ) : (
          <p className="small muted" style={{ marginTop: 10 }}>Enter an entry and a different stop price.</p>
        )}
      </div>
    </section>
  );
}

/** The details panel at its usual size, so the scanner below doesn't jump when the details arrive. */
function DetailSkeleton({ symbol }: { symbol: string }) {
  return (
    <section className="panel stack">
      <Loading height={56} label={`Loading ${symbol}…`} />
      <div className="skeleton" style={{ height: 232 }} aria-hidden="true" />
      <div className="grid two" aria-hidden="true">
        <div className="skeleton sk-detail-col" />
        <div className="skeleton sk-detail-col" />
      </div>
      <div className="skeleton" style={{ height: 210 }} aria-hidden="true" />
    </section>
  );
}

function SetupCard({ s, onUse }: { s: Setup; onUse: () => void }) {
  const { mode } = useMode();
  return (
    <div className={`setup ${s.bias}`}>
      <div className="row between">
        <b className="setup-title">{s.label}</b>
        <span className="tiny muted">
          {s.bias === "long" ? (mode === "expert" ? "Long bias" : "Possible buy pattern") : s.bias === "short" ? "Short bias" : "Caution"}, strength {Math.round(s.strength * 100)}%
        </span>
      </div>
      <Explain e={s.explain} className="small" />
      {s.entry !== undefined && s.stop !== undefined && (
        <div className="row small num" style={{ marginTop: 6 }}>
          <span>Entry {fmtPrice(s.entry)}</span>
          <span className="band-red">Stop {fmtPrice(s.stop)}</span>
          {s.target !== undefined && <span className="band-green">Target {fmtPrice(s.target)} (2R)</span>}
          <button className="linkish" onClick={onUse}>Use in calculator</button>
        </div>
      )}
    </div>
  );
}
