import { Tx } from './db';
import { HttpError } from './http';

export type Currency = 'GC' | 'SC';

/** Atomically change a balance and write a ledger row. amount may be negative. */
export async function adjust(c: Tx, userId: string, currency: Currency, amount: number, kind: string, ref?: string | null, note?: string | null) {
  const col = currency === 'GC' ? 'gc_balance' : 'sc_balance';
  const r = await c.query(
    `update users set ${col} = ${col} + $2 where id = $1 and ${col} + $2 >= 0 returning ${col} as bal`,
    [userId, amount],
  );
  if (r.rowCount !== 1) throw new HttpError(400, currency === 'GC' ? 'Not enough Gold Coins' : 'Not enough Sweeps Coins');
  await c.query(
    `insert into ledger (user_id, currency, amount, balance_after, kind, ref, note) values ($1,$2,$3,$4,$5,$6,$7)`,
    [userId, currency, amount, r.rows[0].bal, kind, ref ?? null, note ?? null],
  );
  return Number(r.rows[0].bal);
}

/** Table chips: GC 1 chip = 1 GC. SC tables use cents: 1 chip = 0.01 SC. */
export const chipsToCurrency = (currency: string, chips: number) => (currency === 'SC' ? chips / 100 : chips);
export const currencyToChips = (currency: string, amount: number) => (currency === 'SC' ? Math.round(amount * 100) : Math.round(amount));
