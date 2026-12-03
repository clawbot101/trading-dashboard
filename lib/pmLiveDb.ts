import { Pool } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __pmLivePool: Pool | undefined;
}

/** Read-only pool for Polymarket live orders. Separate from the trading database. */
export function pmLiveConnectionString(): string | null {
  const raw = (process.env.POLYMARKET_LIVE_DATABASE_URL || "").trim();
  return raw || null;
}

function createPool(connectionString: string) {
  const url = new URL(connectionString);
  url.searchParams.delete("sslmode");
  // Match the trading pool: Vercel instances must stay at one connection.
  const isServerless = Boolean(process.env.VERCEL);
  return new Pool({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: false },
    max: isServerless ? 1 : 2,
    idleTimeoutMillis: isServerless ? 5_000 : 10_000,
    connectionTimeoutMillis: 12_000,
    allowExitOnIdle: isServerless,
  });
}

export function pmLivePool(): Pool | null {
  const cs = pmLiveConnectionString();
  if (!cs) return null;
  if (!global.__pmLivePool) global.__pmLivePool = createPool(cs);
  return global.__pmLivePool;
}
