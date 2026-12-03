import { pmLiveConnectionString, pmLivePool } from "./pmLiveDb";

export type PmLiveOrder = {
  t0: number | null;
  slug: string | null;
  side: string | null;
  gap_bp: number | null;
  status: string | null;
  dry_run: number | null;
  size_usd: number | null;
  shares: number | null;
  filled_shares: number | null;
  avg_fill_px: number | null;
  pnl_usd: number | null;
  skip_reason: string | null;
  error: string | null;
  winner: string | null;
  won: number | null;
  decision_time: string | null;
  written_at: string | null;
  paper_side: string | null;
  paper_px_fill_0_5: number | null;
  diff_px: number | null;
};

export type PmLiveSummary = {
  first_t0: number | null;
  last_t0: number | null;
  now_s: number;
  total_rows: number;
  filled: number;
  unfilled: number;
  rejected: number;
  skipped: number;
  pnl_usd: number;
  spent_usd: number;
  hit_rate: number | null;
  avg_fill_px: number | null;
};

export type PmLiveEquityPoint = { time: number; value: number };

const COLUMNS = [
  "t0",
  "slug",
  "side",
  "gap_bp",
  "status",
  "dry_run",
  "size_usd",
  "shares",
  "filled_shares",
  "avg_fill_px",
  "pnl_usd",
  "skip_reason",
  "error",
  "winner",
  "won",
  "decision_time",
  "written_at",
  "paper_side",
  "paper_px_fill_0_5",
  "diff_px",
] as const;

function publicError(err: unknown): string {
  const code = (err as { code?: string })?.code;
  const msg = String((err as { message?: string })?.message || "");
  if (code === "42P01" || (/pm_live_orders/i.test(msg) && /does not exist/i.test(msg))) {
    return "Table pm_live_orders is not in this database yet. It is created on the first live or dry-run write.";
  }
  if (/password/i.test(msg) || code === "28P01") {
    return "Polymarket live database rejected the login. Add the password to POLYMARKET_LIVE_DATABASE_URL.";
  }
  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "ETIMEDOUT") {
    return "Polymarket live database is unreachable.";
  }
  return "Polymarket live database is unavailable.";
}

export const PM_LIVE_ORDERS_PAGE_SIZE = 30;

/** Connection-test junk before this decision time lives in pm_live_orders_archive only. */
export const PM_LIVE_UI_MIN_DECISION_TIME = "2026-12-03 16:24:50+00";

/** Live UI rows: real book only, after the archive cutoff. */
const LIVE_UI_WHERE = `
  dry_run = 0
  AND COALESCE(NULLIF(decision_time, '')::timestamptz, to_timestamp(t0))
      >= $1::timestamptz
`;

function emptyPayload(
  error: string | null,
  configured: boolean,
  limit = PM_LIVE_ORDERS_PAGE_SIZE,
  offset = 0
) {
  return {
    configured,
    rows: [] as PmLiveOrder[],
    summary: null as PmLiveSummary | null,
    equity: [] as PmLiveEquityPoint[],
    limit,
    offset,
    total: 0,
    error,
  };
}

/** Real orders only (dry_run = 0). Summary + PnL curve always; rows are paginated. */
export async function getPolymarketLiveOrders(
  limit = PM_LIVE_ORDERS_PAGE_SIZE,
  offset = 0
): Promise<{
  configured: boolean;
  rows: PmLiveOrder[];
  summary: PmLiveSummary | null;
  equity: PmLiveEquityPoint[];
  limit: number;
  offset: number;
  total: number;
  error: string | null;
}> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit) || PM_LIVE_ORDERS_PAGE_SIZE), 100);
  const safeOffset = Math.max(0, Math.floor(offset) || 0);

  if (!pmLiveConnectionString()) {
    return emptyPayload("POLYMARKET_LIVE_DATABASE_URL is not set.", false, safeLimit, safeOffset);
  }
  const pool = pmLivePool();
  if (!pool) {
    return emptyPayload("POLYMARKET_LIVE_DATABASE_URL is not set.", false, safeLimit, safeOffset);
  }
  try {
    const minTs = PM_LIVE_UI_MIN_DECISION_TIME;
    const [summaryRes, equityRes, rowsRes] = await Promise.all([
      pool.query(
        `
        SELECT
          MIN(t0)::bigint AS first_t0,
          MAX(t0)::bigint AS last_t0,
          EXTRACT(EPOCH FROM now())::bigint AS now_s,
          COUNT(*)::int AS total_rows,
          COUNT(*) FILTER (WHERE status = 'filled')::int AS filled,
          COUNT(*) FILTER (WHERE status = 'unfilled')::int AS unfilled,
          COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected,
          COUNT(*) FILTER (WHERE status IS NULL OR status NOT IN ('filled','unfilled','rejected'))::int AS skipped,
          COALESCE(SUM(pnl_usd) FILTER (WHERE pnl_usd IS NOT NULL), 0)::float8 AS pnl_usd,
          COALESCE(SUM(size_usd) FILTER (WHERE status = 'filled'), 0)::float8 AS spent_usd,
          AVG(CASE WHEN won IS NOT NULL AND status = 'filled' THEN won::float8 END)::float8 AS hit_rate,
          AVG(avg_fill_px) FILTER (WHERE status = 'filled' AND avg_fill_px IS NOT NULL)::float8 AS avg_fill_px
        FROM pm_live_orders
        WHERE ${LIVE_UI_WHERE}
        `,
        [minTs]
      ),
      pool.query(
        `
        SELECT t0::bigint AS t0, pnl_usd::float8 AS pnl_usd
        FROM pm_live_orders
        WHERE ${LIVE_UI_WHERE}
          AND status = 'filled' AND pnl_usd IS NOT NULL
        ORDER BY t0 ASC
        `,
        [minTs]
      ),
      pool.query(
        `
        SELECT ${COLUMNS.map((c) => `"${c}"`).join(", ")}
        FROM pm_live_orders
        WHERE ${LIVE_UI_WHERE}
        ORDER BY t0 DESC
        LIMIT $2 OFFSET $3
        `,
        [minTs, safeLimit, safeOffset]
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    const total = Number(s.total_rows || 0);
    const summary: PmLiveSummary | null =
      total === 0
        ? null
        : {
            first_t0: s.first_t0 === null || s.first_t0 === undefined ? null : Number(s.first_t0),
            last_t0: s.last_t0 === null || s.last_t0 === undefined ? null : Number(s.last_t0),
            now_s: Number(s.now_s),
            total_rows: total,
            filled: Number(s.filled),
            unfilled: Number(s.unfilled),
            rejected: Number(s.rejected),
            skipped: Number(s.skipped),
            pnl_usd: Number(s.pnl_usd),
            spent_usd: Number(s.spent_usd),
            hit_rate: s.hit_rate === null || s.hit_rate === undefined ? null : Number(s.hit_rate),
            avg_fill_px: s.avg_fill_px === null || s.avg_fill_px === undefined ? null : Number(s.avg_fill_px),
          };

    let cum = 0;
    const equity: PmLiveEquityPoint[] = [];
    for (const row of equityRes.rows) {
      const t0 = Number(row.t0);
      const pnl = Number(row.pnl_usd);
      if (!Number.isFinite(t0) || !Number.isFinite(pnl)) continue;
      if (!equity.length) equity.push({ time: t0, value: 0 });
      cum += pnl;
      equity.push({ time: t0 + 300, value: cum });
    }

    return {
      configured: true,
      rows: rowsRes.rows as PmLiveOrder[],
      summary,
      equity,
      limit: safeLimit,
      offset: safeOffset,
      total,
      error: null,
    };
  } catch (err) {
    return emptyPayload(publicError(err), true, safeLimit, safeOffset);
  }
}
