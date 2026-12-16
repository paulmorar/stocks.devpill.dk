"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { clearClientCache, fetchJson, useRecent } from "@/lib/client";
import { isSearchShortcut, latestGate, moveHighlight } from "@/lib/search";
import { usePortfolio, useWatchlist } from "./lists";
import { ModeToggle } from "./mode";
import { RESEARCH_TABS, resultsReturnTo } from "@/lib/explore";
import { Icon } from "./icon";

type Hit = { symbol: string; name: string; exchange: string; type: string };
type Item = { symbol: string; name?: string; note?: string };

function SearchBox() {
  const router = useRouter();
  const wl = useWatchlist();
  const pf = usePortfolio();
  const recent = useRecent();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const gate = useRef(latestGate());
  const [q, setQ] = useState("");
  // Results remember their query, so Enter never opens a stale match while a newer search is running.
  const [result, setResult] = useState<{ q: string; hits: Hit[]; failed: boolean }>();
  const [open, setOpen] = useState(false);
  const [hl, setHl] = useState(0);
  const [shortcut, setShortcut] = useState("");
  const [said, setSaid] = useState("");

  const query = q.trim();
  const current = result?.q === query ? result : undefined;
  const status = !query ? "idle" : !current ? "loading" : current.failed ? "error" : "done";
  const items: Item[] = query
    ? (current?.hits ?? []).map((h) => ({ symbol: h.symbol, name: h.name, note: h.type === "ETF" ? "ETF" : h.exchange }))
    : recent.list.map((symbol) => ({ symbol }));

  useEffect(() => {
    setShortcut(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl\u00a0K");
    const onKey = (e: KeyboardEvent) => {
      if (!isSearchShortcut(e)) return;
      e.preventDefault();
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body && !box.current?.contains(active)) returnTo.current = active;
      input.current?.focus();
      input.current?.select();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const id = gate.current.next();
    setHl(0);
    if (!query) return;
    const t = setTimeout(() => {
      fetchJson<Hit[]>(`/api/search?q=${encodeURIComponent(query)}`)
        .then((hits) => gate.current.isCurrent(id) && setResult({ q: query, hits, failed: false }))
        .catch(() => gate.current.isCurrent(id) && setResult({ q: query, hits: [], failed: true }));
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  const close = () => {
    setQ("");
    setOpen(false);
    returnTo.current = null;
    input.current?.blur();
  };

  const go = (sym: string) => {
    const s = sym.trim().toUpperCase();
    if (!s) return;
    close();
    router.push(`/stock/${encodeURIComponent(s)}`);
  };

  const message =
    status === "loading" ? "Searching…"
    : status === "error" ? `Search isn't available right now. Press Enter to open ${query.toUpperCase()} as a ticker.`
    : status === "done" && !items.length ? `No matches for “${query}”. Press Enter to open ${query.toUpperCase()} as a ticker.`
    : "";

  return (
    <div
      className="search"
      ref={box}
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        const back = returnTo.current;
        returnTo.current = null;
        setOpen(false);
        // Back to where Cmd/Ctrl+K was pressed; from a result button, back to the input rather than the page body.
        if (back?.isConnected) back.focus();
        else if (e.target !== input.current) input.current?.focus();
      }}
    >
      <input
        id="stock-search"
        ref={input}
        placeholder="Search ticker or company…"
        value={q}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="go"
        onChange={(e) => {
          setQ(e.target.value);
          setSaid("");
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            const next = moveHighlight(hl, e.key === "ArrowDown" ? 1 : -1, items.length);
            setHl(next);
            // Focus stays in the field, so say which result is highlighted.
            const it = items[next];
            setSaid(it ? `${it.symbol}${it.name ? `, ${it.name}` : ""}. Enter opens it.` : "");
          } else if (e.key === "Enter") {
            e.preventDefault();
            go((open && items[hl]?.symbol) || query);
          }
        }}
        aria-label="Search stocks"
        aria-describedby="search-status"
      />
      <span className="search-icon"><Icon name="search" size={18} /></span>
      {shortcut && !q && <kbd className="kbd" aria-hidden>{shortcut}</kbd>}
      <span id="search-status" className="sr-only" aria-live="polite">
        {said || (status === "done" ? `${items.length} result${items.length === 1 ? "" : "s"}` : message)}
      </span>
      {open && (query || items.length > 0) && (
        // Mouse-down would move focus out of the input and close the list before the click lands.
        <div className="results" role="region" aria-label="Search results" onMouseDown={(e) => e.preventDefault()}>
          {!query && (
            <div className="results-head tiny muted">
              <span>Recently viewed</span>
              <button className="linkish" aria-label="Clear recently viewed" onClick={() => recent.replace([])}>Clear</button>
            </div>
          )}
          {items.map((it, i) => {
            const watching = wl.has(it.symbol);
            const owned = pf.has(it.symbol);
            const savingW = wl.saving(it.symbol);
            const savingP = pf.saving(it.symbol);
            return (
              <div key={it.symbol} className={`result${i === hl ? " hl" : ""}`} onMouseEnter={() => setHl(i)}>
                {/* A real link, so Cmd/Ctrl-click and middle-click open the stock in a new tab and leave the list open. */}
                <Link className="open" href={`/stock/${encodeURIComponent(it.symbol)}`} translate="no"
                  onClick={(e) => !(e.metaKey || e.ctrlKey || e.shiftKey) && close()}>
                  <b>{it.symbol}</b>
                  {it.name && <span className="muted small name" title={it.name}>{it.name}</span>}
                  {it.note && <span className="faint tiny">{it.note}</span>}
                </Link>
                <button
                  className={`act${watching ? " on" : ""}`}
                  aria-pressed={watching}
                  aria-label={`${watching ? "Remove" : "Add"} ${it.symbol} ${watching ? "from" : "to"} watchlist`}
                  disabled={!wl.ready || savingW}
                  onClick={() => (watching ? wl.remove(it.symbol) : wl.add(it.symbol))}
                >
                  {savingW ? "Saving…" : watching ? "✓ Watching" : "+ Watch"}
                </button>
                <button
                  className={`act${owned ? " on" : ""}`}
                  aria-pressed={owned}
                  aria-label={`${owned ? "Remove" : "Add"} ${it.symbol} ${owned ? "from" : "to"} portfolio`}
                  disabled={!pf.ready || savingP}
                  onClick={() => (owned ? pf.remove(it.symbol) : pf.add(it.symbol))}
                >
                  {savingP ? "Saving…" : owned ? "✓ Portfolio" : "+ Portfolio"}
                </button>
              </div>
            );
          })}
          {message && <div className="results-msg small muted">{message}</div>}
        </div>
      )}
    </div>
  );
}

const tabOf = (params: URLSearchParams) => RESEARCH_TABS.find((t) => t.id === params.get("tab"))?.id ?? "radar";

function ResearchNavigation() {
  const path = usePathname();
  const params = useSearchParams();
  if (!path.startsWith("/stock")) return <ResearchLinks active={path === "/" ? tabOf(params) : undefined} />;
  // A stock page sits in the view it was opened from, as part of it, not as that page; one opened from search sits in none.
  const from = params.get("from");
  return <ResearchLinks active={from === null ? undefined : tabOf(new URLSearchParams(resultsReturnTo(from).split("?")[1]))} current="true" />;
}

/** The research links; also the loading fallback (no active link yet), so the sidebar has its final height at once. */
function ResearchLinks({ active, current = "page" }: { active?: string; current?: "page" | "true" }) {
  return (
    <nav aria-label="Research navigation">
      {[
        { label: "Research", tabs: RESEARCH_TABS.filter((t) => ["radar", "ranking", "discover"].includes(t.id)) },
        { label: "My workspace", tabs: RESEARCH_TABS.filter((t) => ["watchlist", "portfolio", "lists"].includes(t.id)) },
      ].map((group) => (
        <div className="nav-group" key={group.label}>
          <div className="nav-label">{group.label}</div>
          {group.tabs.map((t) => (
            <Link key={t.id} href={`/?tab=${t.id}`} className={active === t.id ? "active" : ""}
              aria-current={active === t.id ? current : undefined}>
              <Icon name={t.id} /><span>{t.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  return <><span className="brand-mark"><Icon name="day" size={22} /></span><span translate="no">Stock Scout</span></>;
}

const NAV = [
  { href: "/", label: "Research", icon: "ranking" },
  { href: "/day", label: "Day trading", icon: "day" },
  { href: "/learn", label: "Learn", icon: "learn" },
] as const;

/** Phone navigation, fixed at the bottom. Rendered after the page content, so Tab reaches the content first. */
export function MobileNav() {
  const path = usePathname();
  if (path === "/login") return null;
  return (
    <nav className="mobile-nav" aria-label="Main navigation">
      {NAV.map((n) => {
        const active = n.href === "/" ? path === "/" || path.startsWith("/stock") : path.startsWith(n.href);
        return <Link key={n.href} href={n.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
          <Icon name={n.icon} size={19} /><span>{n.label}</span>
        </Link>;
      })}
    </nav>
  );
}

/**
 * Chrome leaves a sideways scroller where it is when keyboard focus lands on a child that is already partly in view,
 * so a focused tab, section link or table header could stay almost hidden. Scroll the scroller, not the page.
 */
function useRevealFocusInScrollers() {
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      if (!(e.target instanceof Element) || !e.target.matches(":focus-visible")) return;
      const scroller = e.target.closest<HTMLElement>(".scroll-x, .section-nav, .mobile-research-tabs");
      if (!scroller) return;
      const r = e.target.getBoundingClientRect();
      const cs = getComputedStyle(scroller);
      const start = scroller.getBoundingClientRect().left + scroller.clientLeft;
      // The scanner keeps room for its pinned first column in scroll-padding-left.
      const left = start + (parseFloat(cs.scrollPaddingLeft) || 0);
      const right = start + scroller.clientWidth - (parseFloat(cs.scrollPaddingRight) || 0);
      if (r.left < left) scroller.scrollLeft -= left - r.left;
      else if (r.right > right) scroller.scrollLeft += r.right - right;
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);
}

export function Header({ authOn = false }: { authOn?: boolean }) {
  const path = usePathname();
  useRevealFocusInScrollers();
  if (path === "/login") {
    return (
      <header className="header">
        <div className="wrap">
          <span className="brand">
            <Brand />
          </span>
        </div>
      </header>
    );
  }
  return (
    <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside className="workspace-sidebar" aria-label="Workspace">
      <Link href="/" className="brand"><Brand /></Link>
      <Suspense fallback={<ResearchLinks />}><ResearchNavigation /></Suspense>
      <nav className="nav-group" aria-label="Tools">
        <div className="nav-label">Tools &amp; learning</div>
        {NAV.slice(1).map((n) => (
          <Link key={n.href} href={n.href} className={path.startsWith(n.href) ? "active" : ""}
            aria-current={path.startsWith(n.href) ? "page" : undefined}>
            <Icon name={n.icon} /><span>{n.label}</span>
          </Link>
        ))}
      </nav>
      <div className="sidebar-note">
        <Icon name="shield" />
        <p>Research, not recommendations.<br /><span>Every score has a story. Read the checks before drawing conclusions.</span></p>
      </div>
    </aside>
    <header className="header workspace-toolbar">
      <div className="wrap">
        <Link href="/" className="brand mobile-brand" aria-label="Stock Scout home"><Brand /></Link>
        <span className="toolbar-context">{path.startsWith("/day") ? "Market scanner" : path.startsWith("/learn") ? "Learning centre" : "Research workspace"}</span>
        <SearchBox />
        <div className="toolbar-actions">
        <ModeToggle />
        {authOn && (
          <form
            method="post"
            action="/api/auth/logout"
            onSubmit={(e) => {
              // Forget the data cached in this browser first. form.submit() doesn't fire this handler again.
              e.preventDefault();
              const form = e.currentTarget;
              void clearClientCache().finally(() => form.submit());
            }}
          >
            <button className="linkish" type="submit" title="Sign out">Sign out</button>
          </form>
        )}
        </div>
      </div>
    </header>
    </>
  );
}
