'use client';

import Link from 'next/link';
import PolymarketLivePanel from './PolymarketLivePanel';
import { PM_LIVE_NAV, PM_STRATEGIES } from '../lib/polymarket-strategies';

/** Full Polymarket live page: real orders from POLYMARKET_LIVE_DATABASE_URL. */
export default function PolymarketLiveView() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        <Link
          href={PM_LIVE_NAV.href}
          className="px-3 py-1 text-sm rounded border border-hl-accent text-hl-accent"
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

      <div>
        <h1 className="text-lg font-semibold">{PM_LIVE_NAV.title}</h1>
        <p className="text-xs text-hl-secondary">{PM_LIVE_NAV.blurb}</p>
      </div>

      <div className="panel p-3 space-y-1 text-xs text-hl-secondary">
        <div className="text-sm text-hl-text font-medium">{PM_LIVE_NAV.label}</div>
        <div>Source: pm_live_orders via POLYMARKET_LIVE_DATABASE_URL (separate from paper DATABASE_URL).</div>
        <div>Shows real fills only (dry_run = 0): summary, cumulative PnL, recent rounds, vs-paper fill px when joined.</div>
      </div>

      <PolymarketLivePanel />
    </div>
  );
}
