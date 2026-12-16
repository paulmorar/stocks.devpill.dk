"use client";

import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { MODE_KEY, type Mode, parseMode } from "@/lib/mode";
import type { Explain as ExplainT } from "@/lib/scoring/types";

/**
 * Expert / Beginner mode. Every explanation in the app is written twice;
 * the mode picks which one leads, and the other is one click away.
 */
export type { Mode };

const Ctx = createContext<{ mode: Mode; setMode: (m: Mode) => void }>({ mode: "beginner", setMode: () => {} });

/**
 * Pages are prerendered in Beginner and switch to the saved mode once React runs. For an Expert reader, `MODE_SCRIPT`
 * holds the main column until then, and `data-mode-ready` releases it in the same paint as the Expert text.
 */
export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<Mode>("beginner");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = parseMode(localStorage.getItem(MODE_KEY));
      if (saved) setModeState(saved);
    } catch {}
    setLoaded(true);
  }, []);
  useLayoutEffect(() => {
    if (loaded) document.documentElement.dataset.modeReady = "";
  }, [loaded]);
  const setMode = useCallback((m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {}
  }, []);
  const value = useMemo(() => ({ mode, setMode }), [mode, setMode]);
  return <Ctx value={value}>{children}</Ctx>;
}

export const useMode = () => use(Ctx);

export function ModeToggle() {
  const { mode, setMode } = useMode();
  return (
    <div className="mode" role="group" aria-label="Explanation level">
      <button className={mode === "beginner" ? "on" : ""} onClick={() => setMode("beginner")} aria-pressed={mode === "beginner"}>
        Beginner
      </button>
      <button className={mode === "expert" ? "on" : ""} onClick={() => setMode("expert")} aria-pressed={mode === "expert"}>
        Expert
      </button>
    </div>
  );
}

/** Shows the explanation for the current mode, with the other version behind a toggle. */
export function Explain({ e, className = "" }: { e: ExplainT; className?: string }) {
  const { mode } = useMode();
  const [other, setOther] = useState(false);
  const main = mode === "expert" ? e.expert : e.simple;
  const alt = mode === "expert" ? e.simple : e.expert;
  return (
    <div className={`explain ${className}`}>
      <p style={{ marginBottom: 4 }}>{main}</p>
      <button className="linkish" aria-expanded={other} onClick={() => setOther((v) => !v)}>
        {other ? "Hide" : "Show"} the {mode === "expert" ? "plain-English" : "technical"} version
      </button>
      {other && <div className="alt">{alt}</div>}
    </div>
  );
}

/** Text that only shows in one mode. */
export function Only({ mode, children }: { mode: Mode; children: ReactNode }) {
  const m = useMode().mode;
  return m === mode ? <>{children}</> : null;
}
