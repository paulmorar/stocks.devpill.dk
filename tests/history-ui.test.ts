import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Disclaimer, HistoryBadge, ScoreCardMini, Term } from "@/components/ui";
import { RankTable } from "@/components/rank-table";
import type { LongTermReport } from "@/lib/analyze";
import { demoCompany } from "@/lib/data/demo";
import { scoreCompany } from "@/lib/scoring/engine";
import { summarize } from "@/lib/scoring/summary";
import { computeTrend } from "@/lib/trend";
import { rank, toRow, withDeltas, type Snapshot } from "@/lib/snapshot";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/mode", () => ({ useMode: () => ({ mode: "expert" }) }));
vi.mock("@/components/lists", () => ({
  useWatchlist: () => ({ ready: true, has: () => false, saving: () => false, add: vi.fn(), remove: vi.fn() }),
}));

function report(years: number): LongTermReport {
  const company = structuredClone(demoCompany("NWSW"));
  if (!company) throw new Error("Missing NWSW fixture");
  company.annual = company.annual.slice(-years);
  const score = scoreCompany(company);
  return {
    ...company, score, summary: summarize(company.profile.name, score),
    trend: computeTrend(company.prices, company.prices, company.prices),
  };
}

describe("accessible research controls", () => {
  it("gives repeated terms separate keyboard-operable definition targets", () => {
    const html = renderToStaticMarkup(createElement(Fragment, null,
      createElement(Term, { id: "pe" }), createElement(Term, { id: "pe" }),
    ));
    const targets = [...html.matchAll(/popovertarget="([^"]+)"/gi)].map((match) => match[1]);
    expect(targets).toHaveLength(2);
    expect(new Set(targets).size).toBe(2);
    for (const id of targets) expect(html).toContain(`id="${id}" popover="auto"`);
    expect(html.match(/<button type="button"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Explain P/E (price-to-earnings)"');
  });

  it("does not nest definition buttons inside company card links", () => {
    const r = report(5);
    expect(r.trend).toBeDefined();
    const html = renderToStaticMarkup(createElement(ScoreCardMini, { r }));
    expect(html).toContain('href="/stock/NWSW"');
    expect(html).toContain("RS");
    expect(html).toContain("Ind");
    expect(html).not.toContain("<button");
    expect(html).not.toMatch(/popovertarget/i);
  });
});

describe("limited-history reporting", () => {
  it("offers stock links with return context and a separate accessible watchlist action", () => {
    const r = report(5);
    const from = "/?tab=ranking&page=3";
    const html = renderToStaticMarkup(createElement(RankTable, { rows: [toRow(r)], returnTo: from }));
    expect(html).toContain('href="/stock/NWSW?from=%2F%3Ftab%3Dranking%26page%3D3"');
    expect(html).toContain('aria-label="Open Northwind Software (demo) (NWSW)"');
    expect(html).toContain('aria-label="Add NWSW to watchlist"');
    expect(html).toContain('aria-pressed="false"');
    expect(renderToStaticMarkup(createElement(ScoreCardMini, { r, returnTo: from }))).toContain(
      'href="/stock/NWSW?from=%2F%3Ftab%3Dranking%26page%3D3"',
    );
  });
  it("preserves history metadata through snapshot serialization and ranking", () => {
    const row = toRow(report(4), ["SP500"]);
    expect(JSON.parse(JSON.stringify(row))).toMatchObject({
      scorable: true, yearsOfHistory: 4, index: ["SP500"],
    });
    expect(rank([row])).toEqual([row]);
  });

  it("labels the ranking table and the live score card", () => {
    const r = report(4);
    const table = renderToStaticMarkup(createElement(RankTable, { rows: [toRow(r)] }));
    const card = renderToStaticMarkup(createElement(ScoreCardMini, { r }));
    expect(table).toContain("Limited history: 4\u00a0years");
    expect(table).toContain("use just 4 annual reports");
    expect(card).toContain("Limited history: 4\u00a0years");
    expect(card).toContain("provisional score");
    expect(card).toContain("early estimate");
    expect(card).toContain("skips checks that need more history");
  });

  it.each([undefined, 3, 5, 10])("does not invent limited-history metadata for %s years", (years) => {
    expect(renderToStaticMarkup(createElement(HistoryBadge, { years }))).toBe("");
  });

  it("does not label excluded stocks as provisionally scored", () => {
    const r = report(3);
    const card = renderToStaticMarkup(createElement(ScoreCardMini, { r }));
    expect(card).toContain("Not scored");
    expect(card).not.toContain("Limited history");
  });

  it("keeps older snapshots readable without changing their eligibility", () => {
    const eligible = toRow(report(5));
    delete eligible.yearsOfHistory;
    const excluded = { ...eligible, symbol: "OLD", scorable: false };
    expect(rank([eligible, excluded])).toEqual([eligible]);
    const table = renderToStaticMarkup(createElement(RankTable, { rows: [eligible] }));
    expect(table).not.toContain("Limited history");
  });

  it("does not compare newly eligible scores with an excluded previous score", () => {
    const row = toRow(report(4));
    const previous: Snapshot = {
      date: "2026-11-01", generatedAt: "", universe: "", attempted: 1, failed: [],
      rows: [{ ...row, scorable: false }],
    };
    expect(withDeltas([row], previous)[0]?.delta).toBeNull();
  });

  it("keeps the financial cautions in plain language", () => {
    const text = renderToStaticMarkup(createElement(Disclaimer));
    expect(text).toContain("not investment advice");
    expect(text).toContain("not a buy or sell signal, a risk rating, or a forecast");
    expect(text).not.toMatch(/[—–“”]/);
  });
});
