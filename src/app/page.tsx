"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { LONG_TERM, reportUrl, scoreDelta, useCached, useMany, useSnapshot } from "@/lib/client";
import type { LongTermReport } from "@/lib/analyze";
import { applyFilters, availableUniverses, DEFAULT_FILTERS, filtersToParams, type Filters, inUniverse, overview, parseFilters, parseSort, RESEARCH_TABS as TABS, type ResearchTab as Tab, resultPage, sortRows, SORTS, type SortKey, type SortOrder, stockHref, UNIVERSES } from "@/lib/explore";
import { COMPANY_CACHE_HOURS } from "@/lib/freshness";
import { rank, type RadarRow, toRow } from "@/lib/snapshot";
import { fmtDate } from "@/lib/util";
import { TTT_PORTFOLIO } from "@/data/ttt-reference";
import { RankingFilters, SectorTiles, UniverseSwitch } from "@/components/explore";
import { SnapshotAge } from "@/components/freshness";
import { ListsSync, NamedLists, useLists, usePortfolio, useWatchlist } from "@/components/lists";
import { Only, useMode } from "@/components/mode";
import { ListNews } from "@/components/news";
import { RankTable } from "@/components/rank-table";
import { Disclaimer, EmptyState, ErrorState, Loading, ScoreCardMini, SkeletonCard, StableLabel, Updating } from "@/components/ui";
import { Icon } from "@/components/icon";

type Meta = { demo: boolean; fmp: boolean; sec: boolean; demoSymbols: string[] };
const NO_META: Meta = { demo: false, fmp: false, sec: false, demoSymbols: [] };
type ScreenId = "undervalued_large_caps" | "growth_technology_stocks" | "aggressive_small_caps" | "undervalued_growth_stocks";

const DESCRIPTIONS: Record<Tab, string> = {
  radar: "High-scoring businesses to research. A strong score is not a buy signal.",
  ranking: "See how companies measure up. Compare the business score with the price trend.",
  portfolio: "A health check for the businesses you own, not a tracker of investment returns.",
  watchlist: "Keep your research shortlist close. Follow the businesses you want to understand.",
  lists: "Organize companies around the questions you are researching.",
  discover: "Find candidates beyond the weekly ranking, then look at what is behind each score.",
};
const SCREENS: { id: ScreenId; label: string }[] = [
  { id: "undervalued_large_caps", label: "Undervalued large caps" },
  { id: "growth_technology_stocks", label: "Growth tech" },
  { id: "aggressive_small_caps", label: "Small-cap growth" },
  { id: "undervalued_growth_stocks", label: "Undervalued growth" },
];
const PAGE = 50;

export default function Home() {
  // The page's one <title>, outside Suspense so the server HTML has it; each research view then names itself
  // (WCAG 2.4.2). Next renders no metadata title on this route, so nothing re-applies a second one over it.
  const [title, setTitle] = useState("Stock Scout");
  return (
    <>
      <title>{title}</title>
      <Suspense fallback={<ResearchSkeleton />}><Results onTitle={setTitle} /></Suspense>
    </>
  );
}

/** The research page's blocks at their usual size, so nothing below moves when the page fills in. */
function ResearchSkeleton() {
  return (
    <div className="stack research-page">
      <Loading height={104} label="Loading your research…" />
      <div className="overview-metrics" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton sk-metric" />)}
      </div>
      <div className="skeleton sk-panel" aria-hidden="true" />
    </div>
  );
}

/** Placeholder rows while the weekly ranking loads. */
const LOADING_SLOTS = Array.from({ length: 8 }, (_, i) => `loading-${i}`);

function Results({ onTitle }: { onTitle: (title: string) => void }) {
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams.toString());
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "radar";
  const screenId = SCREENS.find((s) => s.id === params.get("screen"))?.id ?? "undervalued_large_caps";
  const view = params.get("view") === "cards" ? "cards" : "table";
  const filters = parseFilters(params);
  const listId = params.get("list") ?? undefined;
  const sort = parseSort(params);
  const order: SortOrder = params.get("order") === "asc" ? "asc" : "desc";
  const page = resultPage(params);
  const returnTo = `/${params.size ? `?${params}` : ""}`;
  const { mode } = useMode();
  const wl = useWatchlist();
  const pf = usePortfolio();
  const lists = useLists();
  const [snapAttempt, setSnapAttempt] = useState(0);
  const { snap, error: snapErr, updating: snapUpdating } = useSnapshot(snapAttempt);
  const metaQ = useCached<Meta>("/api/meta", LONG_TERM);
  const meta = metaQ.data ?? (metaQ.error ? NO_META : undefined);
  // Only a bare home URL waits for the saved tab; a URL with a view in it renders that view at once.
  const [urlRead, setUrlRead] = useState(() => params.size > 0);
  const named = lists.doc.lists.filter((l) => l.kind === "custom");
  const selectedList = named.find((l) => l.id === listId) ?? named[0];

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search);
    try {
      const t = localStorage.getItem("scout:tab");
      // Only a bare home URL uses the last view; a shared URL is authoritative.
      if (!initial.size && TABS.some((x) => x.id === t)) initial.set("tab", t!);
      const v = localStorage.getItem("scout:view");
      if (!window.location.search && v === "cards") initial.set("view", v);
    } catch {}
    if (initial.size) window.history.replaceState(null, "", `/?${initial}`);
    setUrlRead(true);
  }, []);

  const updateParams = (next: URLSearchParams, replace = false) => {
    const href = `/${next.size ? `?${next}` : ""}`;
    if (href !== `${window.location.pathname}${window.location.search}`) {
      if (replace) window.history.replaceState(null, "", href);
      else window.history.pushState(null, "", href);
    }
  };
  const change = (key: string, value: string, resetPage = true) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (resetPage) next.delete("page");
    updateParams(next);
  };

  const setFilters = (f: Filters) => {
    const next = filtersToParams(f, new URLSearchParams(params));
    next.delete("page");
    updateParams(next, f.q !== filters.q);
  };
  const pickTab = (t: Tab) => {
    change("tab", t);
    try {
      localStorage.setItem("scout:tab", t);
    } catch {}
  };
  const pickView = (v: "table" | "cards") => {
    change("view", v, false);
    try {
      localStorage.setItem("scout:view", v);
    } catch {}
  };
  const pickSort = (key: SortKey, direction: SortOrder) => {
    const next = new URLSearchParams(params);
    next.set("sort", key);
    next.set("order", direction);
    next.delete("page");
    updateParams(next);
  };
  const rememberPosition = () => {
    try {
      sessionStorage.setItem("scout:results-position", JSON.stringify({ url: returnTo, y: window.scrollY }));
    } catch (e) {
      console.warn("Could not save results position", e);
    }
  };

  const [screenAttempt, setScreenAttempt] = useState(0);
  const screenQ = useCached<{ symbol: string }[]>(tab === "discover" && !meta?.demo ? `/api/screen?id=${screenId}&count=25` : undefined, LONG_TERM, screenAttempt);
  const screen = useMemo(() => screenQ.data?.map((x) => x.symbol) ?? [], [screenQ.data]);
  const screenErr = screenQ.error;

  const snapshotTab = tab === "radar" || tab === "ranking";
  const snapRows = useMemo(() => rank(snap?.rows ?? []), [snap]);
  const snapBy = useMemo(() => new Map(snapRows.map((r) => [r.symbol, r])), [snapRows]);
  const hasSnapshot = snapRows.length > 0;
  const universes = useMemo(() => availableUniverses(snap?.rows ?? []), [snap]);
  // A URL can ask for an index this snapshot has no data for (demo mode); fall back to everything.
  const universe = universes.some((u) => u.id === filters.universe) ? filters.universe : "all";
  const universeRows = useMemo(() => snapRows.filter((r) => inUniverse(r, universe) === true), [snapRows, universe]);
  const universeLabel = universe === "all" ? (snap?.universe ?? "S&P 500 + Nasdaq 100") : (UNIVERSES.find((u) => u.id === universe)?.label ?? "");
  const sectorOverview = useMemo(() => (snap ? overview(snap, universe) : undefined), [snap, universe]);
  const rankingRows = sortRows(applyFilters(snapRows, { ...filters, universe }), sort, order);
  const currentPage = snap ? Math.min(page, Math.max(0, Math.ceil(rankingRows.length / PAGE) - 1)) : page;

  // Lists scored live, on request.
  const liveSymbols = useMemo(() => {
    if (!meta || snapshotTab) return [];
    if (meta.demo) return meta.demoSymbols;
    if (tab === "portfolio") return pf.ready ? pf.list : [];
    if (tab === "watchlist") return wl.ready ? wl.list : [];
    if (tab === "lists") return selectedList?.symbols ?? [];
    return screen;
  }, [meta, snapshotTab, tab, pf.ready, pf.list, wl.ready, wl.list, selectedList, screen]);
  const [liveAttempt, setLiveAttempt] = useState(0);
  const { data, errors, pending, updating } = useMany<LongTermReport>(liveSymbols, reportUrl, LONG_TERM, 3, liveAttempt);
  const failed = Object.entries(errors).filter(([s]) => liveSymbols.includes(s));

  // Change since this browser last saw each score, worked out once per answer while rendering. An effect with state
  // here re-rendered the page once more for every score that arrived, which long lists turned into a render storm.
  const seenDeltas = useRef(new Map<string, { total: number; delta?: number }>());
  const localDeltas = useMemo(() => {
    const out: Record<string, number | undefined> = {};
    for (const [s, r] of Object.entries(data)) {
      if (!r.score.scorable) continue;
      let seen = seenDeltas.current.get(s);
      if (seen?.total !== r.score.total) seenDeltas.current.set(s, (seen = { total: r.score.total, delta: scoreDelta(s, r.score.total) }));
      out[s] = seen.delta;
    }
    return out;
  }, [data]);

  const liveReports = liveSymbols.map((s) => data[s]).filter((r): r is LongTermReport => !!r);
  const liveRows: RadarRow[] = rank(
    liveReports.map((r) => {
      const row = toRow(r);
      const weekly = snapBy.get(r.profile.symbol);
      // Prefer the committed weekly history; fall back to what this browser saw last week.
      const lastWeek = weekly && typeof weekly.delta === "number" ? weekly.score - weekly.delta : undefined;
      return { ...row, delta: lastWeek !== undefined ? row.score - lastWeek : localDeltas[r.profile.symbol] };
    }),
  ).concat(liveReports.filter((r) => !r.score.scorable).map((r) => toRow(r)));

  const radarAll = universeRows.filter((r) => r.score >= 80);
  const radar = sortRows(applyFilters(radarAll, { ...filters, universe }), sort, order);
  const turningUp = universeRows.filter((r) => r.score >= 65 && r.trend === "Recovering").slice(0, 12);
  const holdingsWarn = tab === "portfolio" ? liveRows.filter((r) => r.trend === "Downtrend" || r.flags.length > 0) : [];
  const sortedLiveRows = sortRows(liveRows, sort, order);
  const scoring = liveSymbols.some((s) => !data[s] && !errors[s]);
  const snapLoading = snapshotTab && !snap && !snapErr;
  // Which stocks a personal list or screen holds isn't known yet: placeholder rows hold the table's place.
  const liveUnknown = !snapshotTab && (!meta || !lists.ready || (tab === "discover" && !meta.demo && !screenQ.data && !screenErr));
  // Keeps the sort toolbar in place from the first frame unless the list is known to be empty.
  const mayHaveRows = snapshotTab
    ? !snapErr && (!snap || hasSnapshot)
    : !meta || !lists.ready || scoring || liveSymbols.length > 0 || (tab === "discover" && !meta.demo && !screenQ.data && !screenErr);
  const resultsReady = snapshotTab ? !!snap : !!meta &&
    (tab === "discover" ? meta.demo || !!screenQ.data || !!screenErr : lists.ready) &&
    liveSymbols.every((symbol) => data[symbol] || errors[symbol]);
  const positionRestored = useRef(false);
  useEffect(() => {
    if (!urlRead || positionRestored.current || !resultsReady) return;
    positionRestored.current = true;
    try {
      const raw = sessionStorage.getItem("scout:results-position");
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.url !== returnTo || !Number.isFinite(saved.y) || saved.y < 0) return;
      const frame = requestAnimationFrame(() => {
        window.scrollTo(0, saved.y);
        sessionStorage.removeItem("scout:results-position");
      });
      return () => { cancelAnimationFrame(frame); positionRestored.current = false; };
    } catch (e) {
      console.warn("Could not restore results position", e);
    }
  }, [urlRead, resultsReady, returnTo]);

  const title =
    tab === "radar" ? "On the Radar"
    : tab === "ranking" ? "Full ranking"
    : tab === "portfolio" ? "My portfolio"
    : tab === "watchlist" ? "Watchlist"
    : tab === "lists" ? (selectedList?.name ?? "My lists")
    : "Discover";
  useEffect(() => onTitle(`${title} · Stock Scout`), [onTitle, title]);
  const subtitle =
    snapshotTab && !snap
      ? snapErr ? "The weekly ranking is unavailable" : "Loading the weekly ranking…"
      : tab === "radar"
        ? `${radar.length} of ${radarAll.length} scoring 80+ · ${universeLabel}`
        : tab === "ranking"
          ? `${rankingRows.length} of ${universeRows.length} ranked · ${universeLabel}`
          : tab === "lists" && !selectedList
            ? "No named lists yet"
            : `${liveRows.length} ${liveRows.length === 1 ? "stock" : "stocks"} · scored live`;

  if (!urlRead) return <ResearchSkeleton />;


  return (
    <div className="stack research-page">
      <section className="page-heading">
        <div>
          <div className="eyebrow">Long-term research</div>
          <h1>{title}</h1>
          <p className="muted">{DESCRIPTIONS[tab]}</p>
        </div>
        <div className="heading-actions">
          {meta?.demo && <span className="status-chip" title="Fictional companies with made-up numbers">Demo data</span>}
          <Link className="btn" href="/learn"><Icon name="learn" size={17} /> How scoring works</Link>
        </div>
      </section>

      {snapshotTab && (
        <dl className="overview-metrics" aria-label={`${universeLabel} summary`}>
          <div><dt><Icon name="ranking" />Companies ranked</dt><dd>{snap ? universeRows.length : "—"}</dd><dd className="metric-note">{universeLabel}</dd></div>
          <div><dt><Icon name="radar" />Score 80+</dt><dd className="band-lime">{snap ? radarAll.length : "—"}</dd><dd className="metric-note">On the research radar</dd></div>
          <div><dt><Icon name="day" />In an uptrend</dt><dd>{snap ? universeRows.filter((r) => r.trend === "Uptrend").length : "—"}</dd><dd className="metric-note">Price trend, not business score</dd></div>
          <div><dt><Icon name="info" />With red flags</dt><dd className="band-amber">{snap ? universeRows.filter((r) => r.flags.length > 0).length : "—"}</dd><dd className="metric-note">Read the risks behind the score</dd></div>
        </dl>
      )}

      <div className="mobile-research-tabs">
        <div className="tabs" role="group" aria-label="Research views">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "on" : ""} aria-pressed={tab === t.id} onClick={() => pickTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <section className="panel results-panel" aria-label="Company results">
        <div className="list-head">
          <div>
            <h2>Company scores</h2>
            <div className="small muted">{subtitle}</div>
          </div>
          <div className="meta">
            {snapshotTab && snap?.date && (
              <details className="snapshot-details">
                <summary>Weekly snapshot · {fmtDate(snap.date)}</summary>
                <SnapshotAge snap={snap} />
              </details>
            )}
            {snapLoading && <div className="tiny faint snapshot-loading">Weekly snapshot</div>}
            {snapshotTab ? (
              <div className="tiny faint">
                {snap?.previousDate && <>▲▼ vs {fmtDate(snap.previousDate)} </>}
                <Updating on={snapUpdating}>Checking for a newer ranking…</Updating>
              </div>
            ) : (
              <div className="tiny faint">
                Company data is cached for up to {COMPANY_CACHE_HOURS} hours.{" "}
                <Updating on={updating > 0 || screenQ.updating}>
                  {updating > 0 ? `Updating ${updating} score${updating === 1 ? "" : "s"}…` : "Updating the list…"}
                </Updating>
              </div>
            )}
            {mayHaveRows && (
              <div className="row results-sort">
                <label>Sort by{" "}
                  <select value={sort} onChange={(e) => pickSort(e.target.value as SortKey, order)}>
                    {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </label>
                <button className="btn" onClick={() => pickSort(sort, order === "desc" ? "asc" : "desc")}>
                  <StableLabel current={order === "desc" ? "Highest first" : "Lowest first"} all={["Highest first", "Lowest first"]} />
                </button>
                {!snapshotTab && (
                  <div className="view-toggle" role="group" aria-label="View">
                    <button className={view === "table" ? "on" : ""} aria-pressed={view === "table"} onClick={() => pickView("table")}>Table</button>
                    <button className={view === "cards" ? "on" : ""} aria-pressed={view === "cards"} onClick={() => pickView("cards")}>Cards</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {snapshotTab && ((snapLoading && !meta?.demo) || (hasSnapshot && universes.length > 1)) && (
          <div className="row" style={{ marginBottom: 12 }}>
            <UniverseSwitch value={universe} options={snapLoading ? UNIVERSES : universes} onChange={(u) => setFilters({ ...filters, universe: u })} />
          </div>
        )}

        {/* Snapshot-backed lists. While loading, the real controls and placeholder rows hold the final layout. */}
        {snapLoading && <p className="sr-only" role="status">Loading the weekly ranking…</p>}
        {snapshotTab && snapErr && !snap && (
          <ErrorState title="Couldn't load the weekly ranking." detail={snapErr} onRetry={() => setSnapAttempt((n) => n + 1)}>
            <button className="btn" onClick={() => pickTab("watchlist")}>Open your watchlist</button>
          </ErrorState>
        )}
        {snapshotTab && snap && !hasSnapshot && (
          <div className="banner info small">
            <b>{snap.rows.length ? "None of the imported companies meet the scoring requirements." : "The weekly ranking has no data yet."}</b>{" "}
            {snap.rows.length > 0 && <>A score needs at least 4 annual reports, and funds and REITs get none. </>}
            The scan covers about 515 S&amp;P&nbsp;500 and Nasdaq-100 companies. It runs separately because scanning them all would slow down this page.
            Run <i>Weekly scan</i> from the repository&apos;s GitHub Actions tab, or run{" "}
            <code>npm run scan</code> locally and commit <code>src/data/snapshots</code>. The scheduled scan runs every Sunday.
            You can use <i>My portfolio</i>, <i>Watchlist</i>, or <i>Discover</i> while you wait; those tabs fetch scores when you open them.
          </div>
        )}
        {snapshotTab && (hasSnapshot || snapLoading) && (
          <>
            <RankingFilters filters={filters} onChange={setFilters} />
            <details className="sector-overview">
              <summary>Explore sectors{filters.sector ? `: ${filters.sector}` : ""}</summary>
              {sectorOverview
                ? <SectorTiles overview={sectorOverview} label={universeLabel} active={filters.sector} onPick={(sector) => setFilters({ ...filters, sector })} />
                : <p className="small muted">Loading sectors…</p>}
            </details>
          </>
        )}
        {tab === "radar" && snapLoading && <RankTable rows={[]} order={LOADING_SLOTS} />}
        {tab === "radar" && hasSnapshot && (
          radar.length ? <RankTable rows={radar} returnTo={returnTo} onOpen={rememberPosition} /> : (
            <EmptyState title={radarAll.length ? "No companies match these filters" : "Nothing on the radar this week"}>
              <p>{radarAll.length ? "Try a different trend or remove a filter to widen your search." : `No company in ${universeLabel} scores 80 or more.`}</p>
              <button className="btn" onClick={() => radarAll.length ? setFilters({ ...DEFAULT_FILTERS, universe }) : pickTab("ranking")}>
                {radarAll.length ? "Reset filters" : "Explore the full ranking"}
              </button>
            </EmptyState>
          )
        )}
        {tab === "ranking" && (hasSnapshot || snapLoading) && (
          <>
            <div className="results-pagination">
              <span className="small muted" role="status">
                {snapLoading ? "Loading…" : rankingRows.length ? `${currentPage * PAGE + 1}–${Math.min(rankingRows.length, (currentPage + 1) * PAGE)} of ${rankingRows.length}` : "No stocks match these filters."}
              </span>
              <button className="btn" disabled={snapLoading || currentPage === 0} onClick={() => change("page", String(currentPage), false)}><span aria-hidden="true">←</span> Previous</button>
              <button className="btn" disabled={snapLoading || (currentPage + 1) * PAGE >= rankingRows.length} onClick={() => change("page", String(currentPage + 2), false)}>Next <span aria-hidden="true">→</span></button>
            </div>
            {snapLoading ? <RankTable rows={[]} order={LOADING_SLOTS} /> : rankingRows.length > 0 ? <RankTable rows={rankingRows.slice(currentPage * PAGE, (currentPage + 1) * PAGE)} startRank={currentPage * PAGE + 1} returnTo={returnTo} onOpen={rememberPosition} /> : (
              <EmptyState title="No companies match these filters">
                <p>Your filters may be too narrow. Reset them to see the selected index again.</p>
                <button className="btn" onClick={() => setFilters({ ...DEFAULT_FILTERS, universe })}>Clear all filters</button>
              </EmptyState>
            )}
          </>
        )}
        {snapshotTab && turningUp.length > 0 && (
          <p className="small" style={{ marginTop: 12, marginBottom: 0 }}>
            <b>Turning up</b>{" "}
            <span className="muted">({mode === "expert" ? "65+, just reclaimed the 200-day" : "good companies whose price just started climbing again"}):</span>{" "}
            {turningUp.map((r, i) => (
              <span key={r.symbol}>
                {i > 0 && ", "}
                <Link href={stockHref(r.symbol, returnTo)} onNavigate={rememberPosition} translate="no">{r.symbol}</Link> <span className="faint num">{r.score}</span>
              </span>
            ))}
          </p>
        )}

        {/* Live-scored lists */}
        {(tab === "portfolio" || tab === "watchlist" || tab === "lists") && <ListsSync />}
        {tab === "lists" && (
          <>
            <NamedLists selected={selectedList} onSelect={(id) => change("list", id ?? "")} />
            {!selectedList && (lists.ready || !named.length) && (
              <p className="muted small">
                Named lists group stocks the way you research them, for example &ldquo;Quality at a fair price&rdquo; or &ldquo;Earnings this month&rdquo;.
                Create one above, then use the <b>Lists</b> button on any stock page to add stocks.
              </p>
            )}
            {selectedList && selectedList.symbols.length === 0 && !meta?.demo && (
              <EmptyState title="Make this list your own" icon="lists">
                <p>Find a company, then use its Lists button to add it here.</p>
                <button className="btn primary" onClick={() => document.getElementById("stock-search")?.focus()}><Icon name="search" size={17} /> Find a company</button>
              </EmptyState>
            )}
          </>
        )}
        {tab === "portfolio" && pf.ready && pf.list.length === 0 && !meta?.demo && (
          <EmptyState title="Get to know the businesses you own" icon="portfolio">
            <p>Add companies to see their scores together. This view tracks business quality, not your investment returns.</p>
            <button className="btn primary" onClick={() => document.getElementById("stock-search")?.focus()}><Icon name="search" size={17} /> Add a company</button>
            <details className="sample-list">
              <summary>Prefer to try an example?</summary>
              <p className="small">This adds The Traveling Trader&apos;s 19 example holdings to your portfolio list.</p>
              <button className="btn" onClick={() => pf.addMany(TTT_PORTFOLIO)}>Load example holdings</button>
            </details>
          </EmptyState>
        )}
        {tab === "discover" && !meta?.demo && (
          <div className="row" style={{ marginBottom: 10 }}>
            <div className="tabs">
              {SCREENS.map((s) => (
                <button key={s.id} className={screenId === s.id ? "on" : ""} aria-pressed={screenId === s.id} onClick={() => change("screen", s.id)}>{s.label}</button>
              ))}
            </div>
            <span className="tiny faint">Candidates from Yahoo&apos;s screen, scored here.</span>
          </div>
        )}
        {tab === "discover" && screenErr && !screenQ.data && (
          <ErrorState title="Couldn't load this screen." detail={screenErr} onRetry={() => setScreenAttempt((n) => n + 1)} />
        )}
        {holdingsWarn.length > 0 && (
          <div className="banner warn small" style={{ marginBottom: 10 }}>
            <b>Worth a look:</b>{" "}
            {holdingsWarn.map((r, i) => (
              <span key={r.symbol}>
                {i > 0 && " · "}
                <Link href={stockHref(r.symbol, returnTo)} onNavigate={rememberPosition} translate="no">{r.symbol}</Link>{" "}
                {[r.trend === "Downtrend" ? "downtrend" : "", r.flags.length ? `${r.flags.length} red flag${r.flags.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ")}
              </span>
            ))}
          </div>
        )}
        {/* While scores arrive, rows keep the list's own order and fill in place; the ranking order applies once all are in. */}
        {!snapshotTab && (liveRows.length > 0 || scoring || liveUnknown) && view === "table" && (
          <RankTable rows={sortedLiveRows} order={liveUnknown ? LOADING_SLOTS : scoring ? liveSymbols : undefined} returnTo={returnTo} onOpen={rememberPosition} />
        )}
        {!snapshotTab && view === "cards" && (
          <div className="grid cards">
            {liveUnknown
              ? LOADING_SLOTS.map((s) => <SkeletonCard key={s} />)
              : scoring
              ? liveSymbols.map((s) => data[s]
                ? <ScoreCardMini key={s} r={data[s]!} returnTo={returnTo} onOpen={rememberPosition} />
                : <SkeletonCard key={`sk-${s}`} />)
              : sortedLiveRows.map((row) => data[row.symbol] && <ScoreCardMini key={row.symbol} r={data[row.symbol]!} delta={row.delta ?? undefined} returnTo={returnTo} onOpen={rememberPosition} />)}
          </div>
        )}
        {!snapshotTab && pending > 0 && <p className="sr-only" role="status">Scoring {pending} more…</p>}
        {!snapshotTab && failed.length > 0 && (
          <div className="small muted" style={{ marginTop: 8 }}>
            {failed.length === 1 ? "1 stock" : `${failed.length} stocks`} couldn&apos;t load.{" "}
            <button className="linkish" onClick={() => setLiveAttempt((n) => n + 1)}>Try again</button>
            <details>
              <summary>Why</summary>
              {failed.map(([s, e]) => (
                <div key={s}>
                  <b translate="no">{s}</b>: {e}
                </div>
              ))}
            </details>
          </div>
        )}
        {tab === "watchlist" && wl.ready && !meta?.demo && wl.list.length === 0 && (
          <EmptyState title="Start your research shortlist" icon="watchlist">
            <p>Save companies you want to understand better. You can add them from search or from any ranking row.</p>
            <button className="btn primary" onClick={() => document.getElementById("stock-search")?.focus()}><Icon name="search" size={17} /> Add a company</button>
            <button className="btn" onClick={() => pickTab("ranking")}>Explore the ranking <Icon name="arrow" size={17} /></button>
          </EmptyState>
        )}
        {(tab === "portfolio" || tab === "watchlist" || tab === "lists") && meta && !meta.demo && (
          <ListNews
            key={`${tab}:${selectedList?.id ?? ""}`}
            symbols={liveSymbols}
            name={tab === "portfolio" ? "your portfolio" : tab === "watchlist" ? "your watchlist" : (selectedList?.name ?? "this list")}
          />
        )}
      </section>
      <details className="research-guide">
        <summary><Icon name="info" size={17} /> A score is the start of your research <span>Read the guide</span></summary>
        <Only mode="beginner">
          <p className="muted">
            Companies with enough financial history get a score from 0 to 100. The score covers price, growth, profitability, and financial health.
            The <b>trend</b> shows whether the stock price is rising or falling. A company can score well while its share price falls, so read both.
          </p>
          <p className="small muted">
            <b>On the Radar</b> shows stocks in the S&amp;P&nbsp;500 and Nasdaq-100 that score 80 or more. The weekly scan updates the list each weekend.
            Open a company to see how its score adds up. Select underlined terms to read their definitions.
          </p>
        </Only>
        <Only mode="expert">
          <p className="muted small">
            The fundamentals score runs from 0 to 100: Value 25 · Growth 25 · Quality 30 · Health 20. Checks award partial credit, compare valuation
            with the company&apos;s own history, and include TTM data in growth trends. Red flags cap scores at 59 or 39; F and CAPEX rules apply where relevant.
            Price trend stays separate, using the 200-DMA, 12-1 RS, and industry-peer momentum. Weekly scans show changes since the previous snapshot.
          </p>
        </Only>
        {meta?.demo && <p className="small">Demo mode: fictional sample companies with made-up numbers.</p>}
        {meta && !meta.demo && !meta.fmp && !meta.sec && (
          <p className="tiny faint">Using Yahoo data only, about 4 years of reports. Set <code>SEC_USER_AGENT</code> to add up to 10 years from SEC EDGAR for US companies.</p>
        )}
      </details>
      <Disclaimer />
    </div>
  );
}
