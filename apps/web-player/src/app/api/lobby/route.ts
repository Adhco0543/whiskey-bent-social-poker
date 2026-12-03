import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { handler, ok } from '@/lib/http';
import { maintain, prizePoolFor } from '@/lib/tournaments';
import { scEligible } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const u = await currentUser();
  try { await maintain(); } catch (e) { console.error('maintain', e); }
  const cash = await q(`select id, name, variant, currency, config, state, sort from poker_tables where kind = 'cash' and status = 'open' order by sort, name`);
  const tpls = await q(`select * from sng_templates where active order by sort, buy_in`);
  const open = await q(`select t.id, t.template_id, count(e.id)::int as n, bool_or(e.user_id = $1) as mine
      from tournaments t left join tournament_entries e on e.tournament_id = t.id
      where t.kind = 'sng' and t.status = 'registering' group by t.id`, [u?.id ?? null]);
  const mtts = await q(`select t.*, count(e.id)::int as n, count(e.user_id)::int as humans, bool_or(e.user_id = $1) as mine,
      count(e.id) filter (where e.place is null)::int as remaining
      from tournaments t left join tournament_entries e on e.tournament_id = t.id
      where t.kind = 'mtt' and (t.status in ('registering','running') or (t.status = 'complete' and t.ended_at > now() - interval '2 hours'))
      group by t.id order by case t.status when 'running' then 0 when 'registering' then 1 else 2 end, t.start_at limit 20`, [u?.id ?? null]);
  const mine = u ? await q(`select t.id, t.name, t.kind, t.status, e.table_id, e.place from tournament_entries e join tournaments t on t.id = e.tournament_id
      where e.user_id = $1 and (t.status in ('registering','running')) order by t.created_at desc`, [u.id]) : [];
  return ok({
    serverNow: Date.now(),
    scEligible: u ? await scEligible(u) : false,
    cash: cash.map((t: any) => {
      const seated = t.state.seats.filter((s: any) => s.playerId);
      return {
        id: t.id, name: t.name, variant: t.variant, currency: t.currency, sb: t.state.smallBlind, bb: t.state.bigBlind,
        maxSeats: t.state.maxSeats, players: seated.length, people: seated.filter((s: any) => !s.isBot).length,
        bots: t.config.bots ?? 0, minBuyIn: t.config.minBuyIn, maxBuyIn: t.config.maxBuyIn, description: t.config.description,
        seatedHere: !!u && seated.some((s: any) => s.playerId === u.id),
      };
    }),
    sng: tpls.map((t: any) => {
      const o = open.find((x: any) => x.template_id === t.id);
      return { templateId: t.id, name: t.name, variant: t.variant, seats: t.seats, buyIn: Number(t.buy_in), startingStack: t.starting_stack,
        levelMinutes: Number(t.level_minutes), botFillSeconds: t.bot_fill_seconds, prizePool: Number(t.buy_in) * t.seats,
        registered: o?.n ?? 0, openId: o?.id ?? null, mine: !!o?.mine };
    }),
    mtt: mtts.map((t: any) => ({
      id: t.id, name: t.name, variant: t.variant, status: t.status, startAt: t.start_at, startedAt: t.started_at, buyIn: Number(t.buy_in),
      startingStack: t.starting_stack, entrants: t.n, humans: t.humans, remaining: t.remaining, maxPlayers: t.max_players,
      guarantee: Number(t.guarantee), prizePool: t.status === 'registering' ? prizePoolFor(t, t.humans) : Number(t.prize_pool),
      levelMinutes: Number(t.level_minutes), lateRegLevels: t.late_reg_levels, mine: !!t.mine,
    })),
    mine,
  });
});
