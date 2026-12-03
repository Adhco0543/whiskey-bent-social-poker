import { requireAdmin } from '@/lib/auth';
import { q, tx } from '@/lib/db';
import { body, handler, HttpError, ok } from '@/lib/http';
import { adjust } from '@/lib/wallet';
import { audit } from '@/lib/ratelimit';
import { getSettings, saveSettings } from '@/lib/settings';
import { createCashTable } from '@/lib/tables';
import { cancelTournament, createTournament, startNow } from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req: Request) => {
  await requireAdmin();
  const p = new URL(req.url).searchParams;
  const section = p.get('section') || 'overview';
  if (section === 'overview') {
    const [users] = await q(`select count(*)::int as total, count(*) filter (where created_at > now() - interval '1 day')::int as new_today,
        count(*) filter (where last_login_at > now() - interval '1 day')::int as active_today, coalesce(sum(gc_balance),0)::bigint as gc, coalesce(sum(sc_balance),0)::numeric as sc from users`);
    const [hands] = await q(`select count(*)::int as total, count(*) filter (where created_at > now() - interval '1 day')::int as today from hands`);
    const tables = await q(`select kind, count(*)::int as n from poker_tables where status = 'open' group by kind`);
    const tours = await q(`select status, count(*)::int as n from tournaments group by status`);
    const seated = await q(`select count(*)::int as n from poker_tables pt, jsonb_array_elements(pt.state->'seats') s where pt.status='open' and s->>'playerId' is not null and (s->>'isBot')::boolean = false`);
    return ok({ users, hands, tables, tournaments: tours, seatedPeople: seated[0]?.n ?? 0 });
  }
  if (section === 'users') {
    const search = `%${p.get('q') || ''}%`;
    return ok({ users: await q(`select id, email, username, role, state, gc_balance, sc_balance, banned, self_excluded_until, created_at, last_login_at
      from users where email ilike $1 or username ilike $1 order by created_at desc limit 100`, [search]) });
  }
  if (section === 'ledger') return ok({ ledger: await q(`select l.*, u.username from ledger l join users u on u.id = l.user_id where ($1::uuid is null or l.user_id = $1) order by l.id desc limit 200`, [p.get('user') || null]) });
  if (section === 'tables') return ok({ tables: await q(`select id, kind, name, variant, currency, config, status, sort, state->'smallBlind' as sb, state->'bigBlind' as bb, state->'maxSeats' as seats,
      (select count(*) from jsonb_array_elements(state->'seats') s where s->>'playerId' is not null)::int as players from poker_tables where kind = 'cash' order by status, sort`) });
  if (section === 'tournaments') return ok({
    tournaments: await q(`select t.id, t.kind, t.name, t.variant, t.status, t.buy_in, t.start_at, t.started_at, t.ended_at, t.prize_pool, t.guarantee, t.max_players,
      (select count(*)::int from tournament_entries e where e.tournament_id = t.id) as entrants,
      (select count(*)::int from tournament_entries e where e.tournament_id = t.id and e.user_id is not null) as humans
      from tournaments t order by t.created_at desc limit 60`),
    templates: await q(`select * from sng_templates order by sort`),
    schedule: (await getSettings()).mttSchedule,
  });
  if (section === 'compliance') return ok({ states: await q(`select * from compliance_states order by name`), settings: await getSettings() });
  if (section === 'audit') return ok({ audit: await q(`select a.*, u.username as actor from audit_log a left join users u on u.id = a.actor_id order by a.id desc limit 200`) });
  if (section === 'hands') return ok({ hands: await q(`select id, table_id, hand_no, variant, kind, created_at, record->>'tableName' as table_name, jsonb_array_length(record->'players') as players from hands order by id desc limit 100`) });
  throw new HttpError(400, 'Unknown section');
});

export const POST = handler(async (req: Request) => {
  const admin = await requireAdmin();
  const b = await body(req);
  switch (b.action) {
    case 'adjust_balance': {
      const amount = Number(b.amount);
      if (!amount || !['GC', 'SC'].includes(b.currency)) throw new HttpError(400, 'Enter an amount and currency');
      if (!String(b.reason || '').trim()) throw new HttpError(400, 'A reason is required');
      const bal = await tx((c) => adjust(c, b.userId, b.currency, amount, 'admin_adjustment', admin.id, String(b.reason)));
      await audit(admin.id, 'adjust_balance', b.userId, { amount, currency: b.currency, reason: b.reason });
      return ok({ balance: bal });
    }
    case 'set_banned':
      await q(`update users set banned = $2 where id = $1 and id <> $3`, [b.userId, !!b.banned, admin.id]);
      await audit(admin.id, b.banned ? 'ban_user' : 'unban_user', b.userId);
      return ok({ ok: true });
    case 'set_role':
      if (!['player', 'admin'].includes(b.role)) throw new HttpError(400, 'Bad role');
      await q(`update users set role = $2 where id = $1 and id <> $3`, [b.userId, b.role, admin.id]);
      await audit(admin.id, 'set_role', b.userId, { role: b.role });
      return ok({ ok: true });
    case 'clear_exclusion':
      await q(`update users set self_excluded_until = null where id = $1`, [b.userId]);
      await audit(admin.id, 'clear_self_exclusion', b.userId);
      return ok({ ok: true });
    case 'create_table': {
      const t = b.table || {};
      const sb = Number(t.sb), bb = Number(t.bb);
      if (!t.name || !(bb > 0) || !(sb > 0) || sb > bb) throw new HttpError(400, 'Name and blinds are required');
      const seats = [2, 6, 9].includes(Number(t.maxSeats)) ? Number(t.maxSeats) : 6;
      const id = await createCashTable({
        name: String(t.name), variant: t.variant === 'PLO' ? 'PLO' : 'NLH', currency: t.currency === 'SC' ? 'SC' : 'GC', maxSeats: seats, sb, bb,
        minBuyIn: Number(t.minBuyIn) || bb * 40, maxBuyIn: Number(t.maxBuyIn) || bb * 200, bots: Math.min(seats - 1, Number(t.bots) || 0),
        description: t.description, sort: Number(t.sort) || 50,
      });
      await audit(admin.id, 'create_table', id, t);
      return ok({ id });
    }
    case 'close_table': {
      const r = await q(`select state from poker_tables where id = $1 and kind = 'cash'`, [b.tableId]);
      if (!r[0]) throw new HttpError(404, 'Table not found');
      if (r[0].state.seats.some((s: any) => s.playerId && !s.isBot)) throw new HttpError(400, 'Players are still seated. Close it once they leave.');
      await q(`update poker_tables set status = $2 where id = $1`, [b.tableId, b.reopen ? 'open' : 'closed']);
      await audit(admin.id, b.reopen ? 'reopen_table' : 'close_table', b.tableId);
      return ok({ ok: true });
    }
    case 'create_tournament': {
      const t = b.tournament || {};
      const start = new Date(t.startAt);
      if (!t.name || isNaN(start.getTime())) throw new HttpError(400, 'Name and start time are required');
      const r = await createTournament(null, {
        kind: 'mtt', name: String(t.name), variant: t.variant === 'PLO' ? 'PLO' : 'NLH', buyIn: Number(t.buyIn) || 0,
        startingStack: Number(t.startingStack) || 3000, seatsPerTable: Number(t.seatsPerTable) === 9 ? 9 : 6, maxPlayers: Number(t.maxPlayers) || 60,
        minPlayers: 2, botFill: Number(t.botFill) || 0, levelMinutes: Number(t.levelMinutes) || 5, guarantee: Number(t.guarantee) || 0,
        lateRegLevels: Number(t.lateRegLevels) || 0, startAt: start,
      });
      await audit(admin.id, 'create_tournament', r.id, t);
      return ok({ id: r.id });
    }
    case 'cancel_tournament': {
      const r = await cancelTournament(b.tournamentId);
      await audit(admin.id, 'cancel_tournament', b.tournamentId, r);
      return ok(r);
    }
    case 'start_tournament': {
      const r = await startNow(b.tournamentId);
      await audit(admin.id, 'start_tournament', b.tournamentId);
      return ok(r);
    }
    case 'save_template': {
      const t = b.template || {};
      if (t.id) await q(`update sng_templates set name=$2, variant=$3, seats=$4, buy_in=$5, starting_stack=$6, level_minutes=$7, bot_fill_seconds=$8, active=$9 where id=$1`,
        [t.id, t.name, t.variant, t.seats, t.buyIn, t.startingStack, t.levelMinutes, t.botFillSeconds, t.active !== false]);
      else await q(`insert into sng_templates (name, variant, seats, buy_in, starting_stack, level_minutes, bot_fill_seconds, sort) values ($1,$2,$3,$4,$5,$6,$7,99)`,
        [t.name, t.variant === 'PLO' ? 'PLO' : 'NLH', [2, 6, 9].includes(Number(t.seats)) ? Number(t.seats) : 6, Number(t.buyIn) || 0, Number(t.startingStack) || 1500, Number(t.levelMinutes) || 3, Number(t.botFillSeconds) || 45]);
      await audit(admin.id, 'save_sng_template', t.id ?? t.name, t);
      return ok({ ok: true });
    }
    case 'set_state': {
      await q(`update compliance_states set allowed = $2, sc_allowed = $3, min_age = $4, note = $5 where state = $1`,
        [b.state, !!b.allowed, !!b.scAllowed, Math.max(18, Number(b.minAge) || 18), b.note ?? null]);
      await audit(admin.id, 'set_state_rule', b.state, b);
      return ok({ ok: true });
    }
    case 'save_settings': {
      const s = b.settings || {};
      const next = await saveSettings({
        ...(s.signupBonus && { signupBonus: { gc: Number(s.signupBonus.gc) || 0, sc: Number(s.signupBonus.sc) || 0 } }),
        ...(s.refill && { refill: { threshold: Number(s.refill.threshold) || 0, amount: Number(s.refill.amount) || 0, hours: Number(s.refill.hours) || 4 } }),
        ...(s.dailyGc && { dailyGc: { base: Number(s.dailyGc.base) || 0, perDay: Number(s.dailyGc.perDay) || 0 } }),
        ...(typeof s.scEnabled === 'boolean' && { scEnabled: s.scEnabled }),
        ...(Array.isArray(s.mttSchedule) && { mttSchedule: s.mttSchedule }),
      });
      await audit(admin.id, 'save_settings', 'main', s);
      return ok(next);
    }
    default:
      throw new HttpError(400, 'Unknown action');
  }
});
