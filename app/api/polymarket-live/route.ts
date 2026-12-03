import { NextRequest, NextResponse } from "next/server";
import {
  getPolymarketLiveOrders,
  PM_LIVE_ORDERS_PAGE_SIZE,
} from "../../../lib/polymarket-live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseIntParam(raw: string | null, fallback: number): number {
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

/** Paginated Polymarket live-ledger rows. Read-only. Not the paper books.
 *  GET /api/polymarket-live?limit=30&offset=0  (or page=1 with the same page size)
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const limit = parseIntParam(sp.get("limit"), PM_LIVE_ORDERS_PAGE_SIZE);
  const page = parseIntParam(sp.get("page"), 0);
  const offsetFromPage = page >= 1 ? (page - 1) * limit : null;
  const offset = offsetFromPage ?? parseIntParam(sp.get("offset"), 0);

  const data = await getPolymarketLiveOrders(limit, offset);
  return NextResponse.json({ ok: data.error == null, ...data });
}
