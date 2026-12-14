import { datasetSymbols, demoMode, isDemoDataset } from "@/lib/data";
import { fmpEnabled } from "@/lib/data/fmp";
import { secUserAgent } from "@/lib/data/sec-map";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const asked = new URL(req.url).searchParams.get("data");
  const set = demoMode() && isDemoDataset(asked) ? asked : "demo";
  return NextResponse.json({ demo: demoMode(), fmp: fmpEnabled(), sec: !!secUserAgent(), demoSymbols: datasetSymbols(set).map((s) => s.symbol) });
}
