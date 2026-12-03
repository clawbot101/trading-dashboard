/**
 * SQL queries for the Live Positions page.
 * Fixed for actual production schema.
 */

import { query, queryOne, db } from '../db';
import { getArchivedStrategies } from '../archived-strategies-store';

export interface LivePosition {
  state_key: string;
  updated_at: string;
  session_id: string | null;
  strategy_name: string;
  venue: string;
  symbol: string;
  position_qty: number;
  avg_entry_price: number | null;
  mark_price: number | null;
  unrealized_pnl: number;
  realized_pnl: number;
  leverage: number | null;
  equity: number | null;
  notional: number;
  side: string;
  liquidation_price: number | null;
  margin: number | null;
  funding_accrued: number | null;
  funding_rate: number | null;
  cumulative_fee: number | null;
  cumulative_open_fee: number | null;
  cumulative_close_fee: number | null;
  last_trade_fee: number | null;
  last_trade_ts: string | null;
  total_fee: number;
  adjusted_pnl: number;
  /** Start of the current leg: open from flat, or the fill that flipped side. */
  opened_at: string | null;
}

export interface PositionSummary {
  total_notional_long: number;
  total_notional_short: number;
  net_exposure: number;
  gross_leverage: number;
  total_unrealized_pnl: number;
  total_adjusted_pnl: number;
  total_funding: number | null;
  total_margin: number | null;
  total_fees: number | null;
}

/**
 * Get all live positions.
 */
export async function getLivePositions(
  venue?: string,
  strategy?: string
): Promise<LivePosition[]> {
  const archived = await getArchivedStrategies();
  const params: unknown[] = [[...archived]];
  const filters = [
    'position_qty != 0',
    'strategy_name <> ALL($1::text[])',
  ];
  if (strategy) {
    params.push(strategy);
    filters.push(`strategy_name = $${params.length}`);
  }
  if (venue) {
    params.push(venue);
    filters.push(`venue = $${params.length}`);
  }

  const whereSql = filters.join('\n      AND ');
  const positionColumns = `
        state_key,
        updated_at,
        session_id,
        account_id,
        strategy_name,
        venue,
        symbol,
        position_qty,
        avg_entry_price,
        mark_price,
        unrealized_pnl,
        realized_pnl,
        leverage,
        equity,
        COALESCE(position_notional_usd, ABS(position_qty * COALESCE(mark_price, avg_entry_price, 0))) as notional,
        CASE 
          WHEN position_qty > 0 THEN 'LONG'
          WHEN position_qty < 0 THEN 'SHORT'
          ELSE 'FLAT'
        END as side,
        liquidation_price,
        margin,
        funding_accrued,
        funding_rate,
        cumulative_fee,
        cumulative_open_fee,
        cumulative_close_fee,
        last_trade_fee,
        last_trade_ts,
        (
          SELECT COALESCE(SUM(f.fee), 0)
          FROM fills f
          WHERE f.session_id = trading_state.session_id
            AND f.symbol = trading_state.symbol
        ) as total_fee,
        unrealized_pnl - (
          SELECT COALESCE(SUM(f.fee), 0)
          FROM fills f
          WHERE f.session_id = trading_state.session_id
            AND f.symbol = trading_state.symbol
        ) + COALESCE(funding_accrued, 0) as adjusted_pnl`;

  // Hold time needs the fill that started the current leg. Only the strategy
  // book asks for it; the all-positions page stays on the cheap snapshot.
  if (!strategy) {
    return query<LivePosition>(
      `
        SELECT
          ${positionColumns},
          NULL::timestamptz AS opened_at
        FROM trading_state
        WHERE ${whereSql}
        ORDER BY ABS(unrealized_pnl) DESC
      `,
      params
    );
  }

  // opened_at is the fill that started the current leg. A same-side add does
  // not reset it; a flip or a reopen from flat does.
  const sql = `
    WITH open_pos AS (
      SELECT
        ${positionColumns}
      FROM trading_state
      WHERE ${whereSql}
    ),
    leg_fills AS (
      SELECT
        op.state_key,
        f.ts,
        f.fill_id,
        SUM(
          CASE
            WHEN LOWER(f.side) = 'buy' THEN COALESCE(f.fill_qty, 0)
            ELSE -COALESCE(f.fill_qty, 0)
          END
        ) OVER (
          PARTITION BY op.state_key
          ORDER BY f.ts, f.fill_id
        ) AS running_qty
      FROM open_pos op
      -- Session restarts rewrite trading_state.session_id; fills stay on the
      -- older sessions. Match by strategy + account so hold-time still resolves.
      JOIN trading_sessions fs
        ON fs.strategy_name = op.strategy_name
       AND fs.account_id = op.account_id
      JOIN fills f
        ON f.session_id = fs.session_id
       AND f.venue = op.venue
       AND f.symbol = op.symbol
    ),
    leg_marks AS (
      SELECT
        state_key,
        ts,
        fill_id,
        running_qty,
        LAG(running_qty, 1, 0) OVER (
          PARTITION BY state_key
          ORDER BY ts, fill_id
        ) AS prev_qty
      FROM leg_fills
    ),
    opened AS (
      SELECT DISTINCT ON (state_key)
        state_key,
        ts AS opened_at
      FROM leg_marks
      WHERE ABS(prev_qty) < 1e-8
         OR prev_qty * running_qty < 0
      ORDER BY state_key, ts DESC
    ),
    leg_fees AS (
      SELECT
        op.state_key,
        COALESCE(SUM(f.fee), 0) AS leg_fee
      FROM open_pos op
      INNER JOIN opened od ON od.state_key = op.state_key
      JOIN trading_sessions fs
        ON fs.strategy_name = op.strategy_name
       AND fs.account_id = op.account_id
      JOIN fills f
        ON f.session_id = fs.session_id
       AND f.venue = op.venue
       AND f.symbol = op.symbol
       AND f.ts >= od.opened_at
      GROUP BY op.state_key
    )
    SELECT
      op.state_key,
      op.updated_at,
      op.session_id,
      op.strategy_name,
      op.venue,
      op.symbol,
      op.position_qty,
      op.avg_entry_price,
      op.mark_price,
      op.unrealized_pnl,
      op.realized_pnl,
      op.leverage,
      op.equity,
      op.notional,
      op.side,
      op.liquidation_price,
      op.margin,
      op.funding_accrued,
      op.funding_rate,
      op.cumulative_fee,
      op.cumulative_open_fee,
      op.cumulative_close_fee,
      op.last_trade_fee,
      op.last_trade_ts,
      COALESCE(lf.leg_fee, 0) AS total_fee,
      op.unrealized_pnl - COALESCE(lf.leg_fee, 0) + COALESCE(op.funding_accrued, 0) AS adjusted_pnl,
      od.opened_at
    FROM open_pos op
    LEFT JOIN opened od ON od.state_key = op.state_key
    LEFT JOIN leg_fees lf ON lf.state_key = op.state_key
    ORDER BY ABS(op.unrealized_pnl) DESC
  `;

  return query<LivePosition>(sql, params);
}

/**
 * Get position summary.
 */
export async function getPositionSummary(
  venue?: string,
  strategy?: string
): Promise<PositionSummary | null> {
  // Gross leverage = gross notional / wallet equity (latest equity per account).
  // Do NOT average the leverage *settings* (10x/25x) — that produced ~11x junk.
  const archived = await getArchivedStrategies();
  const params: unknown[] = [[...archived]];
  const filters = [
    'position_qty != 0',
    'strategy_name <> ALL($1::text[])',
  ];
  if (strategy) {
    params.push(strategy);
    filters.push(`strategy_name = $${params.length}`);
  }
  if (venue) {
    params.push(venue);
    filters.push(`venue = $${params.length}`);
  }

  const sql = `
    WITH open_pos AS (
      SELECT
        account_id,
        position_qty,
        COALESCE(
          position_notional_usd,
          ABS(position_qty * COALESCE(mark_price, avg_entry_price, 0))
        ) AS notional,
        unrealized_pnl,
        (
          SELECT COALESCE(SUM(f.fee), 0)
          FROM fills f
          WHERE f.session_id = trading_state.session_id
            AND f.symbol = trading_state.symbol
        ) AS fees,
        COALESCE(funding_accrued, 0) AS funding_accrued,
        margin
      FROM trading_state
      WHERE ${filters.join('\n        AND ')}
    ),
    open_accounts AS (
      SELECT DISTINCT account_id FROM open_pos
    ),
    -- One index seek per open account instead of DISTINCT ON over the whole
    -- equity_snapshots history: Postgres has no loose index scan, so the old form
    -- read all ~87k index rows just to pick the latest per account.
    latest_equity AS (
      SELECT oa.account_id, le.equity
      FROM open_accounts oa
      CROSS JOIN LATERAL (
        SELECT e.equity::float8 AS equity
        FROM equity_snapshots e
        WHERE e.account_id = oa.account_id
        ORDER BY e.ts DESC
        LIMIT 1
      ) le
    )
    SELECT
      COALESCE(SUM(CASE WHEN position_qty > 0 THEN notional ELSE 0 END), 0) AS total_notional_long,
      COALESCE(SUM(CASE WHEN position_qty < 0 THEN notional ELSE 0 END), 0) AS total_notional_short,
      COALESCE(SUM(SIGN(position_qty) * notional), 0) AS net_exposure,
      CASE
        WHEN COALESCE((SELECT SUM(equity) FROM latest_equity), 0) > 0
        THEN (
          COALESCE(SUM(ABS(notional)), 0)
          / (SELECT SUM(equity) FROM latest_equity)
        )
        ELSE NULL
      END AS gross_leverage,
      COALESCE(SUM(unrealized_pnl), 0) AS total_unrealized_pnl,
      COALESCE(SUM(unrealized_pnl - fees + funding_accrued), 0) AS total_adjusted_pnl,
      COALESCE(SUM(funding_accrued), 0) AS total_funding,
      COALESCE(SUM(margin), 0) AS total_margin,
      COALESCE(SUM(fees), 0) AS total_fees
    FROM open_pos
  `;

  return queryOne<PositionSummary>(sql, params);
}

/**
 * Get open orders.
 */
export async function getAllOpenOrders(
  venue?: string,
  strategy?: string
): Promise<any[]> {
  const sql = `
    SELECT DISTINCT ON (strategy_order_id)
      strategy_order_id,
      symbol,
      side,
      order_type,
      price,
      qty,
      event_status,
      ts as created_ts,
      venue
    FROM order_events
    WHERE event_status IN ('open', 'pending', 'new', 'submitted')
    AND strategy_order_id IS NOT NULL
    ORDER BY strategy_order_id, ts DESC
    LIMIT 50
  `;

  return query<any>(sql);
}

/**
 * Get recent fills for a symbol/session.
 */
export async function getRecentFillsForPosition(
  symbol: string,
  strategyName?: string,
  limit = 10
): Promise<any[]> {
  const sql = `
    SELECT 
      f.ts,
      f.symbol,
      f.side,
      f.fill_qty,
      f.fill_price,
      f.fee,
      sess.strategy_name
    FROM fills f
    JOIN trading_sessions sess ON f.session_id = sess.session_id
    WHERE f.symbol = $1
    ${strategyName ? 'AND sess.strategy_name = $2' : ''}
    ORDER BY f.ts DESC
    LIMIT ${strategyName ? '$3' : '$2'}
  `;

  const params = strategyName
    ? [symbol, strategyName, limit]
    : [symbol, limit];

  return query<any>(sql, params);
}

/**
 * Get recent funding payments.
 */
export async function getRecentFundingPayments(
  limit = 20
): Promise<any[]> {
  const sql = `
    SELECT 
      ts,
      session_id,
      venue,
      symbol,
      funding_rate,
      position_qty,
      mark_price,
      payment_amount
    FROM funding_payments
    ORDER BY ts DESC
    LIMIT $1
  `;

  return query<any>(sql, [limit]);
}