"use client";

import { useEffect, useState } from "react";
import { DATASET_COOKIE, LONG_TERM, useCached } from "@/lib/client";

const STATES = [
  { id: "demo", label: "Demo data" },
  { id: "worst", label: "Worst case" },
  { id: "one", label: "One" },
  { id: "empty", label: "Empty" },
  { id: "huge", label: "515 rows" },
] as const;

function pick(id: string) {
  document.cookie = `${DATASET_COOKIE}=${id}; path=/; SameSite=Lax`;
  const url = new URL(location.href);
  url.searchParams.set("data", id);
  location.replace(url);
}

/**
 * Development-only switch between the demo data and the break-ui fixtures (`?data=worst` also works). The choice is
 * kept in a cookie, so it survives navigation and reloads. The layout renders this only outside production builds.
 */
export function DataToggle() {
  const meta = useCached<{ demo: boolean }>("/api/meta", LONG_TERM).data;
  const [current, setCurrent] = useState<string>();
  useEffect(() => {
    const saved = new RegExp(`(?:^|; )${DATASET_COOKIE}=(\\w+)`).exec(document.cookie)?.[1] ?? "demo";
    const asked = new URLSearchParams(location.search).get("data");
    if (asked && asked !== saved && STATES.some((s) => s.id === asked)) pick(asked);
    else setCurrent(saved);
  }, []);
  if (!meta?.demo || !current) return null;
  return (
    <div className="data-toggle" role="group" aria-label="Test data (development only)">
      {STATES.map((s) => (
        <button key={s.id} aria-pressed={current === s.id} onClick={() => pick(s.id)}>{s.label}</button>
      ))}
    </div>
  );
}
