import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { handler, ok } from '@/lib/http';
export const dynamic = 'force-dynamic';
export const GET = handler(async (req: Request) => {
  const u = await requireUser();
  const before = Number(new URL(req.url).searchParams.get('before')) || null;
  const rows = await q(`select h.id, h.table_id, h.hand_no, h.variant, h.kind, h.created_at, hp.net, hp.currency,
      h.record->>'tableName' as table_name, h.record->'board' as board,
      (select p->'cards' from jsonb_array_elements(h.record->'players') p where p->>'playerId' = $1::text limit 1) as my_cards
    from hand_players hp join hands h on h.id = hp.hand_id
    where hp.user_id = $1::uuid and ($2::bigint is null or h.id < $2) order by h.id desc limit 50`, [u.id, before]);
  const stats = await q(`select currency, count(*)::int as hands, sum(net)::bigint as net, count(*) filter (where net > 0)::int as won
    from hand_players where user_id = $1 group by currency`, [u.id]);
  return ok({ hands: rows, stats });
});
