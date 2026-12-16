"use client";

import { useEffect, useEffectEvent, useId, useState } from "react";
import { DEFAULT_FILTERS, type Filters, isDefault, MIN_SCORES, type Overview, TRENDS, type UniverseId, UNIVERSES } from "@/lib/explore";
import { bandOf } from "@/lib/scoring/types";
import { Icon } from "./icon";

/** Choose which index the weekly lists cover. A stock in both indices appears once in the combined view. */
export function UniverseSwitch({ value, options, onChange }: { value: UniverseId; options: typeof UNIVERSES; onChange: (u: UniverseId) => void }) {
  return (
    <div className="view-toggle" role="group" aria-label="Index">
      {options.map((u) => (
        <button key={u.id} className={value === u.id ? "on" : ""} aria-pressed={value === u.id} onClick={() => onChange(u.id)}>
          {u.label}
        </button>
      ))}
    </div>
  );
}

/** Score overview per sector, built from the weekly snapshot. Selecting a tile filters the ranking below. */
export function SectorTiles({ overview: o, label, active, onPick }: { overview: Overview; label: string; active?: string; onPick: (sector?: string) => void }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <p className="small muted" style={{ marginBottom: 8 }}>
        {label}: <b className="num">{o.scored}</b> ranked, <span className="num">{o.excluded}</span> not scored,{" "}
        <span className="num">{o.failed}</span> failed to load
        {o.unknown > 0 && <>, <span className="num">{o.unknown}</span> without index data in this snapshot</>}.
        {" "}Sector figures count ranked stocks only.
      </p>
      <div className="sector-tiles">
        {o.sectors.map((s) => {
          const on = active === s.sector;
          return (
            <button key={s.sector} className={`tile${on ? " on" : ""}`} aria-pressed={on} onClick={() => onPick(on ? undefined : s.sector)}>
              <span className="tile-name">{s.sector}</span>
              <span className="tiny muted num">{s.scored} ranked, {s.top} at 80+</span>
              {s.median !== undefined && (
                <span className="tiny muted">
                  median <b className={`num band-${bandOf(s.median)}`}>{Math.round(s.median)}</b>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The search box keeps exactly what is typed. The address, which the results read, gets the trimmed query once typing
 * pauses, and Next applies it a moment later. Those echoes of what was sent leave the box alone, so fast typing and
 * spaces survive; a change from elsewhere (Reset, Back) replaces the text.
 */
function useQueryText(q: string, write: (text: string) => void) {
  const [text, setText] = useState(q);
  const [seen, setSeen] = useState(q);
  const [sent, setSent] = useState<string[]>([]);
  if (q !== seen) {
    setSeen(q);
    const i = sent.indexOf(q);
    if (i >= 0) setSent(sent.slice(i + 1));
    else {
      setSent([]);
      if (q !== text.trim()) setText(q);
    }
  }
  const onPause = useEffectEvent(() => {
    const trimmed = text.trim();
    if (trimmed === (sent.at(-1) ?? q)) return;
    setSent((s) => [...s, trimmed]);
    write(text);
  });
  useEffect(() => {
    const timer = setTimeout(onPause, 250);
    return () => clearTimeout(timer);
  }, [text]);
  return [text, setText] as const;
}

/** Ranking filters. Reset keeps the selected index, which has its own switch. */
export function RankingFilters({ filters: f, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [text, setText] = useQueryText(f.q, (q) => onChange({ ...f, q }));
  const id = useId();
  const active = [f.trend, f.minScore, f.history !== "all"].filter(Boolean).length;
  const resettable = !isDefault({ ...f, universe: "all" });
  return (
    <div className="row filters">
      <label className="filter-field filter-search">
        <span>Find in these results</span>
        <div className="filter-input">
          <Icon name="search" size={17} />
          <input
            type="search"
            name="filter"
            autoComplete="off"
            spellCheck={false}
            placeholder="Ticker, company or industry…"
            maxLength={40}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </label>
      <button className="btn filters-toggle" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded((v) => !v)}>
        {expanded ? "Hide filters" : "More filters"}{active ? ` (${active})` : ""}
      </button>
      <div className={`filter-options${expanded ? " expanded" : ""}`} id={id} role="group" aria-label="Additional filters">
        <label className="filter-field">
          <span>Price trend</span>
          <select value={f.trend ?? ""} onChange={(e) => onChange({ ...f, trend: TRENDS.find((t) => t === e.target.value) })}>
            <option value="">Any trend</option>
            {TRENDS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="filter-field">
          <span>Business score</span>
          <select value={f.minScore} onChange={(e) => onChange({ ...f, minScore: Number(e.target.value) })}>
            {MIN_SCORES.map((m) => (
              <option key={m} value={m}>{m ? `${m}+` : "Any score"}</option>
            ))}
          </select>
        </label>
        <label className="filter-field">
          <span>Financial history</span>
          <select value={f.history} onChange={(e) => onChange({ ...f, history: e.target.value as Filters["history"] })}>
            <option value="all">Any history</option>
            <option value="full">5+ annual reports</option>
            <option value="limited">Limited history (4 reports)</option>
          </select>
        </label>
      </div>
      {f.sector && (
        <span className="chip">
          {f.sector}
          <button className="linkish" aria-label={`Remove sector filter ${f.sector}`} onClick={() => onChange({ ...f, sector: undefined })}>✕</button>
        </span>
      )}
      {resettable && (
        <button className="linkish" onClick={() => onChange({ ...DEFAULT_FILTERS, universe: f.universe })}>
          Reset filters
        </button>
      )}
    </div>
  );
}
