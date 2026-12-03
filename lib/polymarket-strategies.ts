// Polymarket paper strategies (polymarket-btc5m, pm_strategies.py). No DB access here, so the
// client page can import it. Add an entry whenever a new Polymarket paper run is started.

/** Live tab / page copy for the real BTC 5m book (not paper). */
export const PM_LIVE_NAV = {
  href: '/polymarket/live',
  label: 'BTC 5m live (≥2 bp)',
  title: 'Polymarket BTC 5m live (≥2 bp)',
  blurb:
    'Live BTC Up/Down 5m: |gap| ≥ 2 bp, ask ≤ 0.75, t0 − 10 s, ~$5 FAK. Latency/fill vs paper; observation paper still runs.',
  overview: [
    'Market: BTC Up/Down 5-minute. Entry: |gap| ≥ 2 bp, favoured ask ≤ 0.75. Decision at t0 − 10 s (paper still logs other offsets).',
    'Size ~$5, FAK, hold to resolution. Purpose: live latency / fill vs paper; observation paper still runs in parallel.',
    'Source: pm_live_orders (dry_run = 0) via POLYMARKET_LIVE_DATABASE_URL.',
  ],
} as const;

export type PmStrategyKey = 'btc_5m' | 'btc_5m_d' | 'eth_5m' | 'btc_15m' | 'btc_15m_b5';

export type PmStrategy = {
  key: PmStrategyKey; // UI / API key (may be a value-filter view over another book)
  /** Postgres strategy column in pm_paper_*_all. Defaults to `key`. */
  sourceKey?: 'btc_5m' | 'eth_5m' | 'btc_15m' | 'btc_15m_b5';
  /** When set, summary/rounds use this value-filter slice of the source book. */
  valueFilter?: 'plain' | 'C' | 'D';
  slug: string; // URL: /polymarket/<slug>
  label: string; // selector tab
  asset: 'BTC' | 'ETH';
  windowSeconds: number;
  offsets: number[];
  started: string; // UTC date of the first paper round
  title: string;
  blurb: string;
  overview: string[];
  historyNote: string | null; // backtest reference line, BTC 5m only
  barsNote: string; // how the 14-day bars apply to this strategy
};

export function pmSourceKey(s: PmStrategy): string {
  return s.sourceKey ?? s.key;
}

const COMMON_FILLS =
  'Taker: buy at the decision-time ask, after a 0.3, 0.5, 1.0 or 1.75 second delay, limit 0.01 above the decision average price. Maker: rest a bid on the favoured side (a: join best bid, cancel at t0; b: cancel at t0 plus 5 s). Filled from real trades, queue-aware.';
const SIMULATED =
  'Observation only: no orders are sent and no keys are used. Fills are simulated from the recorded Polymarket order book and trades, so they are not real fills.';

export const PM_STRATEGIES: PmStrategy[] = [
  {
    key: 'btc_5m',
    slug: 'btc-5m',
    label: 'BTC 5m',
    asset: 'BTC',
    windowSeconds: 300,
    offsets: [-20, -15, -10, -5, -3],
    started: '2026-11-24',
    title: 'Polymarket BTC 5-minute start-price gap (paper)',
    blurb:
      'Observation only, no orders. A new BTC Up/Down market opens every 5 minutes, one round each. Each round, buy the side Binance BTC favours before the start, taker or maker, $100 per round.',
    overview: [
      'Side: BTC mid versus the 60-second average of BTC mid since t0 minus 60 s, measured at t0 minus 20, 15, 10, 5 and 3 seconds. Above the average means Up, below means Down. The Polymarket price never picks the side.',
      'Trade only if the gap is at least 2 bp and the favoured side best ask is at most 0.75. Stake $100 per round and decision time. Rounds run 24/7, 288 a day.',
      'Value filters A/B/C use the fixed fair table (C primary, m=0.02). See BTC 5m D for the σ-adjusted Variant D paper book.',
      COMMON_FILLS,
      'Fees: taker 0.05 times (1 - p) per $, maker 0 (rebate ignored). Outcome from the Chainlink TWAP settlement (btc-5m-twap-60), resolved by Polymarket.',
      'Decision rule after 14 days (made by a person): taker 0.5 s at -10 s with at least +3% per $ and at least 60% fill, or maker with at least +3% per $ and at least 30 fills a day. History for comparison: about +5% at -10 s, +8% at -5 s.',
      SIMULATED,
    ],
    historyNote: 'History for comparison: about +5% per $ at -10 s and +8% at -5 s (2,000 markets, gap at least 2 bp).',
    barsNote: '14-day rule check (at -10 s, to be decided by a person)',
  },
  {
    key: 'btc_5m_d',
    sourceKey: 'btc_5m',
    valueFilter: 'D',
    slug: 'btc-5m-d',
    label: 'BTC 5m D (σ)',
    asset: 'BTC',
    windowSeconds: 300,
    offsets: [-20, -15, -10, -5, -3],
    started: '2026-12-03',
    title: 'Polymarket BTC 5m Variant D — σ-adjusted fair (paper)',
    blurb:
      'Same BTC 5m 2 bp universe as the main paper book, but only Variant D: σ-adjusted fair (calmer = more aggressive, high vol = stricter). Observation only; compare to C after ~1,000 signals.',
    overview: [
      'Same markets and 2 bp / ask ≤ 0.75 gate as BTC 5m. Logged on the same paper process; this tab shows only rows that pass Variant D.',
      'fair_D = 0.5 + (fair − 0.5) × clip(σ_ref/σ, 0.60, 1.40) from 30m 1s return σ. Pass if walked $5 price ≤ breakeven_D − 0.02, and not a one-sided chase (|gap|/(σ√τ) ≥ 2 with an expensive walk).',
      'Purpose: paper-only A/B vs C vs D. Do not use for live until ~1,000 D signals are compared to C.',
      COMMON_FILLS,
      SIMULATED,
    ],
    historyNote: null,
    barsNote: 'Compare to BTC 5m Value C at -10 s after ~1,000 Variant D signals',
  },
  {
    key: 'eth_5m',
    slug: 'eth-5m',
    label: 'ETH 5m',
    asset: 'ETH',
    windowSeconds: 300,
    offsets: [-20, -15, -10, -5, -3],
    started: '2026-11-27',
    title: 'Polymarket ETH 5-minute start-price gap (paper)',
    blurb:
      'Observation only, no orders. A new ETH Up/Down market opens every 5 minutes. Same rule as BTC 5m, with Binance ETH instead of BTC, $100 per round.',
    overview: [
      'Side: Binance ETHUSDT futures mid versus the 60-second average of ETH mid since t0 minus 60 s, measured at t0 minus 20, 15, 10, 5 and 3 seconds. Above the average means Up, below means Down. The Polymarket price never picks the side.',
      'Trade only if the gap is at least 2 bp and the favoured side best ask is at most 0.75, the BTC 5m thresholds, not tuned for ETH (ETH moves more in bp, so more rounds pass the gap filter). Stake $100 per round and decision time. 288 rounds a day.',
      COMMON_FILLS,
      'Fees: taker 0.01 times (1 - p) per $ (ETH markets use fee rate 0.01), maker 0 (rebate ignored). Outcome from the Chainlink ETH/USD TWAP settlement (eth-5m-twap-60), resolved by Polymarket.',
      SIMULATED,
    ],
    historyNote: null,
    barsNote: 'Rule check at -10 s using the BTC 5m bars (reference only, no ETH-specific rule yet)',
  },
  {
    key: 'btc_15m',
    slug: 'btc-15m',
    label: 'BTC 15m',
    asset: 'BTC',
    windowSeconds: 900,
    offsets: [-20, -15, -10, -5, -3],
    started: '2026-11-27',
    title: 'Polymarket BTC 15-minute start-price gap (paper)',
    blurb:
      'Observation only, no orders. A new BTC Up/Down market opens every 15 minutes, 96 a day. Same pre-start rule as BTC 5m, $100 per round.',
    overview: [
      'The start price is the same 60-second Chainlink TWAP (btc-15m-twap-60), so the side is picked the same way: BTC mid versus the 60-second average since t0 minus 60 s, at t0 minus 20, 15, 10, 5 and 3 seconds. The window after t0 is 15 minutes instead of 5.',
      'Trade only if the gap is at least 2 bp and the favoured side best ask is at most 0.75 (BTC 5m thresholds, not tuned). Stake $100 per round and decision time.',
      COMMON_FILLS,
      'Fees: taker 0.05 times (1 - p) per $, maker 0 (rebate ignored). Outcome from the Chainlink BTC/USD TWAP settlement, resolved by Polymarket.',
      SIMULATED,
    ],
    historyNote: null,
    barsNote: 'Rule check at -10 s using the BTC 5m bars (reference only, no 15m-specific rule yet)',
  },
  {
    key: 'btc_15m_b5',
    slug: 'btc-15m-b5',
    label: 'BTC 15m, 5 bp',
    asset: 'BTC',
    windowSeconds: 900,
    offsets: [-20, -15, -10, -5, -3],
    started: '2026-11-27',
    title: 'Polymarket BTC 15-minute, |gap| at least 5 bp (paper)',
    blurb:
      'Observation only, no orders. Same rule as BTC 15m, with a stricter gap filter of 5 bp instead of 2 bp. A new BTC Up/Down market opens every 15 minutes, 96 a day, $100 per round.',
    overview: [
      'Side and timing as BTC 15m: BTC mid versus the 60-second average since t0 minus 60 s, at t0 minus 20, 15, 10, 5 and 3 seconds. Above the average means Up, below means Down. The Polymarket price never picks the side.',
      'Trade only if |gap| is at least 5 bp and the favoured side best ask is at most 0.75. Stake $100 per round and decision time. The 5 bp filter was chosen after looking at the BTC 15m 2 bp data (OOS_ADDENDUM_02_btc15m_b5.md). Rows from 2026-11-27 04:45 UTC are backfilled from the 2 bp run and are exploratory; confirmatory rows start at 2026-11-30 05:28:43 UTC.',
      COMMON_FILLS,
      'Fees: taker 0.05 times (1 - p) per $, about 210 bp of the stake at a 0.58 price, maker 0 (rebate ignored). Outcome from the Chainlink BTC/USD TWAP settlement, resolved by Polymarket.',
      SIMULATED,
    ],
    historyNote: null,
    barsNote: 'Rule check at -10 s (primary: taker 0.5 s, 5 bp filter). Confirmatory sample only after 2026-11-30 05:28:43 UTC; not enough rows for a verdict yet.',
  },
];

export const PM_DEFAULT_STRATEGY = PM_STRATEGIES[0];

export function pmStrategyBySlug(slug: string | null | undefined): PmStrategy | undefined {
  return PM_STRATEGIES.find((s) => s.slug === slug);
}

export function pmStrategyByKey(key: string | null | undefined): PmStrategy | undefined {
  return PM_STRATEGIES.find((s) => s.key === key);
}

/**
 * A market row is written after it resolves (about window + 1 min after t0), so the newest
 * row is normally under two windows old. Allow extra time for slow resolutions.
 */
export function pmFreshLimitSeconds(s: PmStrategy) {
  return 2 * s.windowSeconds + 600;
}
