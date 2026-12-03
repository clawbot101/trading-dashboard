'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import PmEquityChart from './PmEquityChart';
import type { PmLiveEquityPoint, PmLiveOrder, PmLiveSummary } from '../lib/polymarket-live';
import { PM_LIVE_NAV } from '../lib/polymarket-strategies';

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

/** Turn slug/t0 like btc-updown-5m-1796319300 into "BTC 5m · 2026-12-03 16:55–17:00 UTC". */
function marketLabel(row: { slug?: string | null; t0?: number | null }) {
  const slug = row.slug || '';
  const fromSlug = slug.match(/(?:^|-)(\d{9,12})$/);
  const t0 = Number(row.t0 ?? fromSlug?.[1]);
  if (!Number.isFinite(t0) || t0 <= 0) return slug || '—';

  let windowSec = 300;
  let asset = 'BTC';
  if (/eth/i.test(slug)) asset = 'ETH';
  if (/15m/i.test(slug)) windowSec = 900;
  else if (/5m/i.test(slug)) windowSec = 300;

  const start = new Date(t0 * 1000);
  const end = new Date((t0 + windowSec) * 1000);
  const day = start.toISOString().slice(0, 10);
  const hhmm = (d: Date) => d.toISOString().slice(11, 16);
  const endDay = end.toISOString().slice(0, 10);
  const endClock = endDay === day ? hhmm(end) : `${endDay} ${hhmm(end)}`;
  return `${asset} ${windowSec / 60}m · ${day} ${hhmm(start)}–${endClock} UTC`;
}

function statusLabel(row: PmLiveOrder) {
  if (row.status) return row.status;
  if (row.skip_reason) return 'skipped';
  return 'pending';
}

/** Short human reason for rejected / unfilled / skipped rows. */
function failureReason(row: PmLiveOrder): string | null {
  const raw = (row.error || row.skip_reason || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower.includes('max accuracy of 2 decimals') || lower.includes('invalid amounts')) {
    return 'invalid amounts (maker ≤2 decimals, taker ≤4)';
  }
  if (lower.includes('not enough balance') || lower.includes('insufficient')) {
    return 'insufficient balance';
  }
  if (lower.includes('geoblock') || lower.includes('blocked')) {
    return 'geoblocked';
  }
  if (lower.includes('clob_clock_offset')) {
    const m = raw.match(/clob_clock_offset\(([^)]+)\)/i);
    return m ? `clock offset ${m[1]}` : 'clock offset too large';
  }
  if (lower.includes('gap<') || lower.includes('gap <')) return raw;
  if (lower.includes('max_orders_per_day')) return 'max orders/day hit';
  if (lower.includes('polyapiexception')) {
    const nested = raw.match(/error_message[=:]?\s*(\{.*\}|'[^']+'|"[^"]+")/i);
    if (nested) {
      try {
        const inner = nested[1].replace(/^['"]|['"]$/g, '');
        const parsed = JSON.parse(inner.replace(/'/g, '"'));
        if (parsed?.error) return String(parsed.error);
      } catch {
        /* fall through */
      }
    }
    const short = raw.replace(/^PolyApiException:\s*/i, '').slice(0, 120);
    return short || 'API error';
  }
  return raw.length > 140 ? `${raw.slice(0, 137)}…` : raw;
}

/** Polymarket live ledger: summary, fill PnL curve, orders under the chart (30 / page). */
export default function PolymarketLivePanel({ paused = false }: { paused?: boolean }) {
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
  const summary: PmLiveSummary | null = data?.summary ?? null;
  const equity: PmLiveEquityPoint[] = data?.equity ?? [];
  const totalRows = Number(data?.total ?? summary?.total_rows ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const problem = data?.error || (error ? 'Could not load Polymarket live orders.' : null);
  const configured = data?.configured !== false;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <div>
          <div className="text-xs text-hl-secondary">{PM_LIVE_NAV.label}</div>
          <div className="text-[10px] text-hl-muted">
            Real fills · ~$5 FAK · t0−10s · |gap| ≥ 2 bp (pm_live_orders, dry_run = 0). Paper tabs stay observation-only.
          </div>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-hl-muted">
          {summary ? <span>{summary.total_rows} rounds · {summary.filled} fills</span> : null}
          <Link href="/polymarket/btc-5m" className="hover:text-hl-text">
            Paper tabs
          </Link>
        </div>
      </div>

      {problem ? (
        <div className="panel p-4 text-sm text-hl-secondary">
          {problem}
          {!configured ? (
            <div className="text-[10px] text-hl-muted mt-1">
              Set POLYMARKET_LIVE_DATABASE_URL in .env.local (local) or Vercel env (deploy).
            </div>
          ) : null}
        </div>
      ) : !summary && rows.length === 0 ? (
        <div className="panel p-4 text-sm text-hl-muted">No Polymarket live orders yet.</div>
      ) : (
        <>
          {summary ? (
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Live PnL" value={usd(summary.pnl_usd)} tone={summary.pnl_usd} />
              <Stat label="Fills" value={String(summary.filled)} sub={`${summary.spent_usd.toFixed(2)} spent`} />
              <Stat
                label="Win rate"
                value={summary.hit_rate == null ? '—' : `${(summary.hit_rate * 100).toFixed(0)}%`}
                sub="of resolved fills"
              />
              <Stat label="Avg fill price" value={num(summary.avg_fill_px, 3)} sub="0–1 share px" />
              <Stat label="Unfilled / rejected" value={`${summary.unfilled} / ${summary.rejected}`} />
              <Stat label="Skipped / other" value={String(summary.skipped)} />
            </div>
          ) : null}

          {equity.length >= 2 ? (
            <div className="panel p-3">
              <div className="text-xs text-hl-secondary mb-2">Cumulative PnL from fills</div>
              <PmEquityChart
                series={[{ name: 'Live PnL', color: '#38bdf8', points: equity }]}
                base={0}
                baseTitle="0"
                height={200}
              />
            </div>
          ) : null}

          <div className="panel p-4">
            <div className="flex items-baseline justify-between gap-3 mb-2 flex-wrap">
              <div className="text-xs text-hl-secondary">Orders</div>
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
                  {rows.map((row) => {
                    const bad = row.status === 'rejected' || row.status === 'unfilled';
                    const reason = failureReason(row);
                    return (
                    <tr
                      key={`${row.t0}-${row.dry_run}-${row.slug}`}
                      className={`border-b border-hl-border/40 ${
                        bad ? 'bg-hl-loss/10 text-hl-loss' : ''
                      }`}
                    >
                      <td className="py-1.5 text-hl-muted whitespace-nowrap">{when(row)}</td>
                      <td className="py-1.5 whitespace-nowrap" title={row.slug || undefined}>
                        {marketLabel(row)}
                      </td>
                      <td className="py-1.5">
                        {row.side || '—'}
                        {row.paper_side && row.paper_side !== row.side ? (
                          <span className="text-hl-muted"> · paper {row.paper_side}</span>
                        ) : null}
                      </td>
                      <td className="py-1.5 text-right font-num">{num(row.gap_bp, 2)}</td>
                      <td className="py-1.5" title={row.error || row.skip_reason || undefined}>
                        <span className={bad ? 'font-medium text-hl-loss' : undefined}>
                          {statusLabel(row)}
                        </span>
                        {reason ? (
                          <span className={bad ? 'text-hl-loss' : 'text-hl-muted'}> · {reason}</span>
                        ) : null}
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
                    );
                  })}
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
        </>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: number | null;
}) {
  const color =
    tone === null || tone === undefined
      ? 'text-hl-text'
      : tone > 0
        ? 'text-hl-profit'
        : tone < 0
          ? 'text-hl-loss'
          : 'text-hl-text';
  return (
    <div className="panel p-3">
      <div className="text-xs text-hl-secondary">{label}</div>
      <div className={`font-num text-lg ${color}`}>{value}</div>
      {sub ? <div className="text-[10px] text-hl-muted font-num">{sub}</div> : null}
    </div>
  );
}
