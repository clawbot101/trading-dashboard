'use client';

import { useState } from 'react';
import useSWR from 'swr';
import type { PmLiveOrder } from '../lib/polymarket-live';

/** Keep in sync with PM_LIVE_ORDERS_PAGE_SIZE in lib/polymarket-live.ts */
const PAGE_SIZE = 30;

const fetcher = async (url: string) => {
  const r = await fetch(url);
  return r.json();
};

function usd(n: number | null | undefined) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  const v = Number(n);
  const sign = v >= 0 ? '+' : '−';
  return `${sign}$${Math.abs(v).toFixed(2)}`;
}

function num(n: number | null | undefined, dp = 2) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return Number(n).toFixed(dp);
}

function when(row: { decision_time?: string | null; t0?: number | null }) {
  if (row.decision_time) {
    return String(row.decision_time).replace('T', ' ').replace(/\.\d+/, '').replace('+00:00', ' UTC');
  }
  if (row.t0) return new Date(Number(row.t0) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  return '—';
}

function statusLabel(row: PmLiveOrder) {
  if (row.status) return row.status;
  if (row.skip_reason) return 'skipped';
  return 'pending';
}

/** Paginated live orders table — 30 rows per page. */
export default function PolymarketLiveOrdersTable({ paused = false }: { paused?: boolean }) {
  const [page, setPage] = useState(1);
  const offset = (page - 1) * PAGE_SIZE;
  const { data, error } = useSWR(
    `/api/polymarket-live?limit=${PAGE_SIZE}&offset=${offset}`,
    fetcher,
    {
      refreshInterval: paused ? 0 : 30000,
      keepPreviousData: true,
    }
  );
  const rows: PmLiveOrder[] = data?.rows ?? [];
  const totalRows = Number(data?.total ?? data?.summary?.total_rows ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const problem = data?.error || (error ? 'Could not load Polymarket live orders.' : null);
  const configured = data?.configured !== false;

  if (problem) {
    return (
      <div className="panel p-4 text-sm text-hl-secondary">
        {problem}
        {!configured ? (
          <div className="text-[10px] text-hl-muted mt-1">
            Set POLYMARKET_LIVE_DATABASE_URL in .env.local (local) or Vercel env (deploy).
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="panel p-4">
      <div className="flex items-baseline justify-between gap-3 mb-2 flex-wrap">
        <div className="text-xs text-hl-secondary">Detailed orders</div>
        <div className="text-[10px] text-hl-muted">
          {totalRows} rounds · {PAGE_SIZE} per page
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-hl-border text-[10px] uppercase tracking-wide text-hl-muted">
              <th className="pb-2 text-left font-normal">Time</th>
              <th className="pb-2 text-left font-normal">Market</th>
              <th className="pb-2 text-left font-normal">Side</th>
              <th className="pb-2 text-right font-normal">Gap bp</th>
              <th className="pb-2 text-left font-normal">Status</th>
              <th className="pb-2 text-right font-normal">Size</th>
              <th className="pb-2 text-right font-normal">Fill</th>
              <th className="pb-2 text-right font-normal">PnL</th>
              <th className="pb-2 text-right font-normal">vs paper px</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.t0}-${row.dry_run}-${row.slug}`} className="border-b border-hl-border/40">
                <td className="py-1.5 text-hl-muted whitespace-nowrap">{when(row)}</td>
                <td className="py-1.5">{row.slug || '—'}</td>
                <td className="py-1.5">
                  {row.side || '—'}
                  {row.paper_side && row.paper_side !== row.side ? (
                    <span className="text-hl-muted"> · paper {row.paper_side}</span>
                  ) : null}
                </td>
                <td className="py-1.5 text-right font-num">{num(row.gap_bp, 2)}</td>
                <td className="py-1.5">
                  {statusLabel(row)}
                  {row.skip_reason ? <span className="text-hl-muted"> · {row.skip_reason}</span> : null}
                  {row.winner ? <span className="text-hl-muted"> · won {row.winner}</span> : null}
                </td>
                <td className="py-1.5 text-right font-num">
                  {row.size_usd != null ? `$${num(row.size_usd, 2)}` : '—'}
                </td>
                <td className="py-1.5 text-right font-num">
                  {row.filled_shares != null
                    ? `${num(row.filled_shares, 2)} @ ${num(row.avg_fill_px, 3)}`
                    : '—'}
                </td>
                <td
                  className={`py-1.5 text-right font-num ${
                    Number(row.pnl_usd) > 0
                      ? 'text-hl-profit'
                      : Number(row.pnl_usd) < 0
                        ? 'text-hl-loss'
                        : ''
                  }`}
                >
                  {row.pnl_usd == null ? '—' : usd(row.pnl_usd)}
                </td>
                <td className="py-1.5 text-right font-num text-hl-muted">
                  {row.diff_px == null ? '—' : num(row.diff_px, 4)}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-4 text-hl-muted text-sm">
                  No orders on this page.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {totalRows > 0 ? (
        <div className="flex items-center justify-between mt-3 text-sm">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="px-3 py-1 rounded bg-hl-hover disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Previous
          </button>
          <div className="text-hl-secondary">
            Page {page} of {totalPages} ({totalRows} orders)
          </div>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="px-3 py-1 rounded bg-hl-hover disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}
