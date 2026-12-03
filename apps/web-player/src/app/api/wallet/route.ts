import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { handler, ok } from '@/lib/http';
export const dynamic = 'force-dynamic';
export const GET = handler(async () => {
  const u = await requireUser();
  const ledger = await q(`select id, currency, amount, balance_after, kind, ref, note, created_at from ledger where user_id = $1 order by id desc limit 100`, [u.id]);
  return ok({ gc: Number(u.gc_balance), sc: Number(u.sc_balance), ledger });
});
