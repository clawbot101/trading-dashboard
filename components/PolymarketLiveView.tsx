'use client';

import Link from 'next/link';
import PolymarketLivePanel from './PolymarketLivePanel';
import { PM_STRATEGIES } from '../lib/polymarket-strategies';

/** Full Polymarket Live page: real orders from POLYMARKET_LIVE_DATABASE_URL. */
export default function PolymarketLiveView() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        <Link
          href="/polymarket/live"
          className="px-3 py-1 text-sm rounded border border-hl-accent text-hl-accent"
        >
          Live
        </Link>
        {PM_STRATEGIES.map((s) => (
          <Link
            key={s.key}
            href={`/polymarket/${s.slug}`}
            className="px-3 py-1 text-sm rounded border border-hl-border text-hl-secondary hover:text-hl-text"
          >
            {s.label}
          </Link>
        ))}
      </div>

      <div>
        <h1 className="text-lg font-semibold">Polymarket BTC 5-minute (live)</h1>
        <p className="text-xs text-hl-secondary">
          Live ledger for the BTC Up/Down 5m bot. Sizes are small (~$5). Paper strategy tabs remain
          observation-only simulations.
        </p>
      </div>

      <div className="panel p-3 space-y-1 text-xs text-hl-secondary">
        <div className="text-sm text-hl-text font-medium">Live book</div>
        <div>Source: pm_live_orders via POLYMARKET_LIVE_DATABASE_URL (separate from paper DATABASE_URL).</div>
        <div>Shows real fills only (dry_run = 0): summary, cumulative PnL, recent rounds, vs-paper fill px when joined.</div>
      </div>

      <PolymarketLivePanel />
    </div>
  );
}
