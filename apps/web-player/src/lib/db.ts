import { Pool, PoolClient } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var __wbPool: Pool | undefined;
}

function makePool() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error('DATABASE_URL is not configured');
  const local = /localhost|127\.0\.0\.1/.test(url);
  return new Pool({
    connectionString: url,
    max: local ? 10 : 3,
    idleTimeoutMillis: 10_000,
    ssl: local ? undefined : { rejectUnauthorized: false },
  });
}

export function pool(): Pool {
  if (!global.__wbPool) global.__wbPool = makePool();
  return global.__wbPool;
}

export async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const r = await pool().query(sql, params);
  return r.rows as T[];
}

export async function one<T = any>(sql: string, params: any[] = []): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows[0] ?? null;
}

export type Tx = PoolClient;

export async function tx<T>(fn: (c: Tx) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    try { await c.query('rollback'); } catch {}
    throw e;
  } finally {
    c.release();
  }
}
