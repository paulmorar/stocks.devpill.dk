import latest from "@/data/snapshots/latest.json";
import { analyzeLongTerm } from "@/lib/analyze";
import { fail, json } from "@/lib/api";
import { datasetSymbols, demoMode, isDemoDataset } from "@/lib/data";
import { rank, type Snapshot, toRow, withDeltas } from "@/lib/snapshot";
import { isoDate } from "@/lib/util";

/**
 * The weekly snapshot (committed by the scan workflow). In demo mode, built live from the sample companies, shaped
 * like a real scan: excluded rows after the ranked ones, and for the worst case a previous week and a failed symbol.
 */
export async function GET(req: Request) {
  try {
    if (demoMode()) {
      const asked = new URL(req.url).searchParams.get("data");
      const set = isDemoDataset(asked) ? asked : "demo";
      const rows = await Promise.all(datasetSymbols(set).map(async ({ symbol, index }) => toRow(await analyzeLongTerm(symbol), index)));
      const now = new Date();
      // Rises, falls, no change and one new entry in the change column.
      const shift = [27, -12, 0, 3, -31, 1, -1, 9];
      const prev: Snapshot | undefined = set === "worst"
        ? {
          date: isoDate(new Date(now.getTime() - 7 * 86400000)), generatedAt: "", universe: "", attempted: rows.length, failed: [],
          rows: rows.slice(1).map((r, i) => ({ ...r, score: r.score - (shift[i] ?? 0) })),
        }
        : undefined;
      const snap: Snapshot = {
        date: isoDate(now), generatedAt: now.toISOString(),
        universe: set === "worst" || set === "huge" ? "S&P 500 and Nasdaq-100" : "Demo companies",
        previousDate: prev?.date,
        attempted: rows.length + (set === "worst" ? 1 : 0),
        rows: rank(withDeltas(rows, prev)).concat(rows.filter((r) => !r.scorable)),
        failed: set === "worst" ? [{ symbol: "MRGT", error: "Yahoo returned no fundamentals", index: ["SP500"] }] : [],
      };
      return json(snap, 60);
    }
    return json(latest as Snapshot, 60 * 60);
  } catch (e) {
    return fail(e);
  }
}
