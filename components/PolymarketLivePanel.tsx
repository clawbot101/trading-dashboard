'use client';

import Link from 'next/link';
import useSWR from 'swr';
import PmEquityChart from './PmEquityChart';
import type { PmLiveEquityPoint, PmLiveSummary } from '../lib/polymarket-live';
import { PM_LIVE_NAV } from '../lib/polymarket-strategies';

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

/** Polymarket live ledger: summary + fill PnL curve. Detailed orders live on a separate page. */
export default function PolymarketLivePanel({ paused = false }: { paused?: boolean }) {
  // Summary + equity only; table rows load on /polymarket/live/orders.
  const { data, error } = useSWR('/api/polymarket-live?limit=1&offset=0', fetcher, {
    refreshInterval: paused ? 0 : 30000,
    keepPreviousData: true,
  });
  const summary: PmLiveSummary | null = data?.summary ?? null;
  const equity: PmLiveEquityPoint[] = data?.equity ?? [];
  const totalRows = Number(data?.total ?? summary?.total_rows ?? 0);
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
      ) : !summary && totalRows === 0 ? (
        <div className="panel p-4 text-sm text-hl-muted">No Polymarket live orders yet.</div>
      ) : (
        <>
          {summary ? (
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Live PnL" value={usd(summary.pnl_usd)} tone={summary.pnl_usd} />
              <Stat label="Fills" value={String(summary.filled)} sub={`${summary.spent_usd.toFixed(2)} spent`} />
              <Stat label="Hit rate" value={summary.hit_rate == null ? '—' : `${(summary.hit_rate * 100).toFixed(0)}%`} />
              <Stat label="Avg fill px" value={num(summary.avg_fill_px, 3)} />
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

          <Link
            href={PM_LIVE_NAV.ordersHref}
            className="panel p-4 flex items-center justify-between gap-3 hover:bg-hl-hover transition-colors group"
          >
            <div>
              <div className="text-sm text-hl-text font-medium">Detailed orders</div>
              <div className="text-[10px] text-hl-muted">
                {totalRows > 0
                  ? `${totalRows} rounds · 30 per page · status, fill, PnL, vs paper`
                  : 'All live rounds, paginated'}
              </div>
            </div>
            <span className="text-hl-accent text-lg group-hover:translate-x-0.5 transition-transform" aria-hidden>
              →
            </span>
          </Link>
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
