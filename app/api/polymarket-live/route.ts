import { NextResponse } from "next/server";
import { getPolymarketLiveOrders } from "../../../lib/polymarket-live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Recent Polymarket live-ledger rows. Read-only. Not the paper books. */
export async function GET() {
  const data = await getPolymarketLiveOrders(40);
  return NextResponse.json({ ok: data.error == null, ...data });
}
