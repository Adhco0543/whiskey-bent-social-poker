import { q } from '@/lib/db';
import { handler, ok } from '@/lib/http';
export const dynamic = 'force-dynamic';
export const GET = handler(async () => {
  const winners = await q(`select u.username, sum(hp.net)::bigint as net, count(*)::int as hands from hand_players hp join users u on u.id = hp.user_id
     where hp.currency = 'GC' and hp.created_at > now() - interval '7 days' group by u.username order by net desc limit 25`);
  const tourneys = await q(`select u.username, count(*) filter (where e.place = 1)::int as wins, count(*) filter (where e.prize > 0)::int as cashes,
       sum(e.prize)::bigint as winnings from tournament_entries e join users u on u.id = e.user_id where e.place is not null
       group by u.username having sum(e.prize) > 0 order by winnings desc limit 25`);
  return ok({ winners, tourneys });
});
