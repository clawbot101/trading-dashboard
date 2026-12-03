'use client';

import Link from 'next/link';
import PolymarketLiveOrdersTable from './PolymarketLiveOrdersTable';
import { PM_LIVE_NAV, PM_STRATEGIES } from '../lib/polymarket-strategies';

/** Dedicated page for paginated Polymarket live order detail. */
export default function PolymarketLiveOrdersView() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        <Link
          href={PM_LIVE_NAV.href}
          className="px-3 py-1 text-sm rounded border border-hl-border text-hl-secondary hover:text-hl-text"
        >
          {PM_LIVE_NAV.label}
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

      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-lg font-semibold">Detailed live orders</h1>
          <p className="text-xs text-hl-secondary">
            BTC 5m live fills · 30 per page · {PM_LIVE_NAV.blurb}
          </p>
        </div>
        <Link href={PM_LIVE_NAV.href} className="text-sm text-hl-accent hover:underline">
          ← Live summary
        </Link>
      </div>

      <PolymarketLiveOrdersTable />
    </div>
  );
}
