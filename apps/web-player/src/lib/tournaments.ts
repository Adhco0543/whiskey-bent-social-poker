import { one, q, tx, Tx } from './db';
import { HttpError } from './http';
import { adjust } from './wallet';
import { getSettings } from './settings';
import { saveHand, saveTable, TableRow } from './tables';
import { createTable, EngineEvent, seatPlayer, tick, TableState, clearSeat, currentLevel } from '../engine/game';
import { decideBot, BOT_NAMES } from '../engine/bot';
import { balance, betweenHands, blindStructure, payouts } from '../engine/tournament';
import { shuffle } from '../engine/cards';
import type { Variant } from '../engine/evaluate';

export interface TournamentRow {
  id: string; kind: 'sng' | 'mtt'; name: string; variant: Variant; buy_in: string; starting_stack: number;
  seats_per_table: number; max_players: number; min_players: number; bot_fill: number; level_minutes: string;
  levels: { sb: number; bb: number; ante: number }[]; payout_pct: number[] | null; guarantee: string; prize_pool: string;
  late_reg_levels: number; start_at: string | null; started_at: string | null; ended_at: string | null; first_reg_at: string | null;
  status: 'registering' | 'running' | 'complete' | 'cancelled'; template_id: string | null; created_at: string;
}

const ready = (t: TableState, now: number) => betweenHands(t) && (t.nextHandAt === null || now >= t.nextHandAt);

async function entrantCounts(c: Tx, tid: string) {
  const r = await c.query(
    `select count(*)::int as total, count(user_id)::int as humans, count(*) filter (where place is null)::int as remaining,
            count(user_id) filter (where place is null)::int as humans_left
       from tournament_entries where tournament_id = $1`, [tid]);
  return r.rows[0] as { total: number; humans: number; remaining: number; humans_left: number };
}

export function prizePoolFor(t: TournamentRow, humans: number) {
  return Math.max(Number(t.guarantee), Number(t.buy_in) * humans);
}

async function payPlace(c: Tx, t: TournamentRow, entry: any, place: number, total: number) {
  const pool = Number(t.prize_pool);
  const table = payouts(pool, total, t.payout_pct);
  const prize = table[place - 1] ?? 0;
  await c.query(`update tournament_entries set place = $2, prize = $3, busted_at = now() where id = $1`, [entry.id, place, entry.user_id ? prize : 0]);
  if (entry.user_id && prize > 0) await adjust(c, entry.user_id, 'GC', prize, 'tournament_prize', t.id, `${t.name} — place ${place}`);
}

/** Record eliminations, finish the tournament when one player remains. */
export async function handleTournamentEvents(c: Tx, t: TournamentRow, row: TableRow, events: EngineEvent[], now: number) {
  for (const e of events) {
    if (e.type === 'hand_complete') await saveHand(c, row, e.record);
  }
  const busts = events.filter((e) => e.type === 'bust') as Extract<EngineEvent, { type: 'bust' }>[];
  for (const b of busts) {
    const entry = await findEntry(c, t.id, b.playerId);
    if (!entry || entry.place !== null) continue;
    const counts = await entrantCounts(c, t.id);
    await payPlace(c, t, entry, counts.remaining, counts.total);
  }
  if (busts.length) await maybeFinish(c, t, now);
}

async function findEntry(c: Tx, tid: string, playerId: string) {
  if (playerId.startsWith('bot:')) {
    const id = Number(playerId.slice(4));
    return (await c.query(`select * from tournament_entries where tournament_id = $1 and id = $2`, [tid, id])).rows[0];
  }
  return (await c.query(`select * from tournament_entries where tournament_id = $1 and user_id = $2`, [tid, playerId])).rows[0];
}

async function maybeFinish(c: Tx, t: TournamentRow, now: number) {
  const counts = await entrantCounts(c, t.id);
  if (counts.remaining > 1 && counts.humans_left > 0) return false;
  // Award remaining places by chip count (if no people are left, computer players are ranked instantly)
  const tables = (await c.query(`select * from poker_tables where tournament_id = $1 and status = 'open' order by id for update`, [t.id])).rows as TableRow[];
  const stacks = new Map<string, number>();
  for (const tb of tables) for (const s of tb.state.seats) if (s.playerId) stacks.set(s.playerId, s.stack + (tb.state.hand && tb.state.hand.street !== 'complete' ? s.total : 0));
  const left = (await c.query(`select * from tournament_entries where tournament_id = $1 and place is null`, [t.id])).rows;
  left.sort((a: any, b: any) => (stacks.get(pid(b)) ?? 0) - (stacks.get(pid(a)) ?? 0));
  let place = left.length;
  for (const e of left.slice().reverse()) { await payPlace(c, t, e, place, counts.total); place--; }
  await c.query(`update tournaments set status = 'complete', ended_at = now() where id = $1`, [t.id]);
  await c.query(`update poker_tables set status = 'closed', due_at = null where tournament_id = $1`, [t.id]);
  t.status = 'complete';
  return true;
}

const pid = (e: any) => (e.user_id ? e.user_id : `bot:${e.id}`);

/** Run all tables in a tournament: deal, bots, timeouts, balancing. */
export async function tickTournament(tid: string, force = false) {
  const now = Date.now();
  if (!force) {
    const due = await one<{ due: string | null }>(`select min(due_at) as due from poker_tables where tournament_id = $1 and status = 'open'`, [tid]);
    if (!due?.due || new Date(due.due).getTime() > now) return;
  }
  await tx(async (c) => {
    const t = (await c.query(`select * from tournaments where id = $1 for update`, [tid])).rows[0] as TournamentRow;
    if (!t || t.status !== 'running') return;
    const rows = (await c.query(`select * from poker_tables where tournament_id = $1 and status = 'open' order by id for update`, [tid])).rows as TableRow[];
    const dirty = new Set<string>();
    // clear eliminated players from tables that are about to deal
    for (const r of rows) {
      if (!ready(r.state, now)) continue;
      for (const s of r.state.seats) if (s.playerId && s.stack <= 0) { clearSeat(r.state, s.index); dirty.add(r.id); }
    }
    const { moves, closed } = balance(rows.map((r) => r.state), t.seats_per_table, now, (s) => ready(s, now));
    for (const m of moves) {
      dirty.add(m.fromTable); dirty.add(m.toTable);
      const entryId = m.playerId.startsWith('bot:') ? Number(m.playerId.slice(4)) : null;
      if (entryId) await c.query(`update tournament_entries set table_id = $2 where id = $1`, [entryId, m.toTable]);
      else await c.query(`update tournament_entries set table_id = $3 where tournament_id = $1 and user_id = $2`, [tid, m.playerId, m.toTable]);
    }
    for (const id of closed) { await c.query(`update poker_tables set status = 'closed', due_at = null, state = $2 where id = $1`, [id, rows.find((r) => r.id === id)!.state]); }
    for (const r of rows) {
      if (closed.includes(r.id)) continue;
      const events: EngineEvent[] = [];
      const changed = tick(r.state, now, events, (st, i) => decideBot(st, i));
      if (changed) dirty.add(r.id);
      if (events.length) await handleTournamentEvents(c, t, r, events, now);
      if ((t.status as string) === 'complete') break;
    }
    if ((t.status as string) === 'complete') return;
    for (const r of rows) if (dirty.has(r.id) && !closed.includes(r.id)) await saveTable(c, r, r.state);
  });
}

export async function createTournament(c: Tx | null, opts: {
  kind: 'sng' | 'mtt'; name: string; variant: Variant; buyIn: number; startingStack: number; seatsPerTable: number;
  maxPlayers: number; minPlayers: number; botFill: number; levelMinutes: number; guarantee?: number; lateRegLevels?: number;
  startAt?: Date | null; templateId?: string | null; speed?: 'turbo' | 'regular';
}) {
  const levels = blindStructure(opts.startingStack, opts.speed ?? (opts.kind === 'sng' ? 'turbo' : 'regular'));
  const sql = `insert into tournaments (kind, name, variant, buy_in, starting_stack, seats_per_table, max_players, min_players, bot_fill,
      level_minutes, levels, guarantee, prize_pool, late_reg_levels, start_at, template_id)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$13,$14,$15) returning *`;
  const params = [opts.kind, opts.name, opts.variant, opts.buyIn, opts.startingStack, opts.seatsPerTable, opts.maxPlayers, opts.minPlayers,
    opts.botFill, opts.levelMinutes, JSON.stringify(levels), opts.guarantee ?? 0, opts.lateRegLevels ?? 0, opts.startAt ?? null, opts.templateId ?? null];
  const r = c ? (await c.query(sql, params)).rows[0] : (await q(sql, params))[0];
  return r as TournamentRow;
}

function newTourneyTable(t: TournamentRow, k: number, now: number): TableState {
  const startedAt = t.started_at ? new Date(t.started_at).getTime() : now;
  return createTable({
    id: `${t.id.slice(0, 8)}-${k}`, name: `${t.name} · Table ${k}`, variant: t.variant, mode: t.kind, currency: 'CHIPS',
    maxSeats: t.seats_per_table, smallBlind: t.levels[0].sb, bigBlind: t.levels[0].bb, actionMs: 20000,
    clock: { startedAt, levelMs: Number(t.level_minutes) * 60000, levels: t.levels },
  });
}

export async function startTournament(c: Tx, t: TournamentRow, now: number) {
  let entries = (await c.query(`select * from tournament_entries where tournament_id = $1 order by id`, [t.id])).rows;
  const humans = entries.filter((e: any) => e.user_id).length;
  if (humans === 0) {
    await c.query(`update tournaments set status = 'cancelled', ended_at = now() where id = $1`, [t.id]);
    return;
  }
  const target = Math.min(t.max_players, Math.max(t.min_players, t.bot_fill, entries.length));
  const used = new Set(entries.map((e: any) => e.bot_name));
  const names = shuffle(BOT_NAMES.filter((n) => !used.has(n)));
  for (let i = entries.length; i < target; i++) {
    const nm = names[(i - entries.length) % names.length] + (i - entries.length >= names.length ? ` ${Math.floor((i - entries.length) / names.length) + 1}` : '');
    await c.query(`insert into tournament_entries (tournament_id, bot_name) values ($1,$2)`, [t.id, nm]);
  }
  entries = (await c.query(
    `select e.*, u.username from tournament_entries e left join users u on u.id = e.user_id where tournament_id = $1 order by id`, [t.id])).rows;
  const nTables = Math.ceil(entries.length / t.seats_per_table);
  t.started_at = new Date(now).toISOString();
  const tables: TableState[] = [];
  for (let k = 1; k <= nTables; k++) tables.push(newTourneyTable(t, k, now));
  const order = shuffle(entries);
  order.forEach((e: any, i: number) => {
    const tb = tables[i % nTables];
    const seat = tb.seats.find((s) => !s.playerId)!;
    seatPlayer(tb, seat.index, { playerId: pid(e), name: e.user_id ? e.username : e.bot_name, isBot: !e.user_id, stack: t.starting_stack }, now);
    e._table = tb.id;
  });
  for (const tb of tables) tb.nextHandAt = now + 4000;
  for (const tb of tables) {
    await c.query(
      `insert into poker_tables (id, kind, name, variant, currency, state, tournament_id, due_at) values ($1,$2,$3,$4,'CHIPS',$5,$6,$7)`,
      [tb.id, t.kind, tb.name, t.variant, tb, t.id, new Date(now + 4000)],
    );
  }
  for (const e of order) await c.query(`update tournament_entries set table_id = $2 where id = $1`, [e.id, e._table]);
  await c.query(`update tournaments set status = 'running', started_at = $2, prize_pool = $3 where id = $1`, [t.id, new Date(now), prizePoolFor(t, humans)]);
}

export async function register(tid: string, user: { id: string; username: string }) {
  return tx(async (c) => {
    const t = (await c.query(`select * from tournaments where id = $1 for update`, [tid])).rows[0] as TournamentRow;
    if (!t) throw new HttpError(404, 'Tournament not found');
    const now = Date.now();
    const counts = await entrantCounts(c, tid);
    if (counts.total >= t.max_players) throw new HttpError(400, 'This tournament is full');
    const existing = (await c.query(`select 1 from tournament_entries where tournament_id = $1 and user_id = $2`, [tid, user.id])).rows[0];
    if (existing) throw new HttpError(400, 'You are already registered');
    if (t.status === 'running') {
      const level = Math.floor((now - new Date(t.started_at!).getTime()) / (Number(t.level_minutes) * 60000));
      if (t.kind !== 'mtt' || level >= t.late_reg_levels) throw new HttpError(400, 'Registration is closed');
    } else if (t.status !== 'registering') throw new HttpError(400, 'Registration is closed');
    if (Number(t.buy_in) > 0) await adjust(c, user.id, 'GC', -Number(t.buy_in), 'tournament_buy_in', t.id, t.name);
    const e = (await c.query(`insert into tournament_entries (tournament_id, user_id) values ($1,$2) returning *`, [tid, user.id])).rows[0];
    if (!t.first_reg_at) await c.query(`update tournaments set first_reg_at = now() where id = $1`, [tid]);
    if (t.status === 'running') {
      // late registration: seat at the shortest table or open a new one
      const rows = (await c.query(`select * from poker_tables where tournament_id = $1 and status = 'open' order by id for update`, [tid])).rows as TableRow[];
      const withRoom = rows.filter((r) => r.state.seats.some((s) => !s.playerId)).sort((a, b) =>
        a.state.seats.filter((s) => s.playerId).length - b.state.seats.filter((s) => s.playerId).length);
      let row = withRoom[0];
      if (!row) {
        const k = (await c.query(`select count(*)::int as n from poker_tables where tournament_id = $1`, [tid])).rows[0].n + 1;
        const st = newTourneyTable(t, k, now);
        await c.query(`insert into poker_tables (id, kind, name, variant, currency, state, tournament_id) values ($1,$2,$3,$4,'CHIPS',$5,$6)`, [st.id, t.kind, st.name, t.variant, st, tid]);
        row = (await c.query(`select * from poker_tables where id = $1 for update`, [st.id])).rows[0];
      }
      const seat = row.state.seats.find((s) => !s.playerId)!;
      seatPlayer(row.state, seat.index, { playerId: user.id, name: user.username, isBot: false, stack: t.starting_stack }, now);
      await saveTable(c, row, row.state);
      await c.query(`update tournament_entries set table_id = $2 where id = $1`, [e.id, row.id]);
      const humans = (await entrantCounts(c, tid)).humans;
      await c.query(`update tournaments set prize_pool = $2 where id = $1`, [tid, prizePoolFor(t, humans)]);
    } else {
      const humans = (await entrantCounts(c, tid)).humans;
      await c.query(`update tournaments set prize_pool = $2 where id = $1`, [tid, prizePoolFor(t, humans)]);
      if (t.kind === 'sng' && counts.total + 1 >= t.max_players) await startTournament(c, { ...t }, now);
    }
    return { ok: true };
  });
}

export async function unregister(tid: string, userId: string) {
  return tx(async (c) => {
    const t = (await c.query(`select * from tournaments where id = $1 for update`, [tid])).rows[0] as TournamentRow;
    if (!t) throw new HttpError(404, 'Tournament not found');
    if (t.status !== 'registering') throw new HttpError(400, 'The tournament has already started');
    const e = (await c.query(`delete from tournament_entries where tournament_id = $1 and user_id = $2 returning *`, [tid, userId])).rows[0];
    if (!e) throw new HttpError(400, 'You are not registered');
    if (Number(t.buy_in) > 0) await adjust(c, userId, 'GC', Number(t.buy_in), 'tournament_refund', t.id, t.name);
    const humans = (await entrantCounts(c, tid)).humans;
    await c.query(`update tournaments set prize_pool = $2 where id = $1`, [tid, prizePoolFor(t, humans)]);
    return { ok: true };
  });
}

/** Fill a Sit & Go with computer players and start it now. */
export async function fillAndStart(tid: string, userId: string) {
  return tx(async (c) => {
    const t = (await c.query(`select * from tournaments where id = $1 for update`, [tid])).rows[0] as TournamentRow;
    if (!t || t.kind !== 'sng' || t.status !== 'registering') throw new HttpError(400, 'This Sit & Go cannot be started');
    const mine = (await c.query(`select 1 from tournament_entries where tournament_id = $1 and user_id = $2`, [tid, userId])).rows[0];
    if (!mine) throw new HttpError(403, 'Register first');
    await startTournament(c, { ...t, bot_fill: t.max_players }, Date.now());
    return { ok: true };
  });
}

/** Admin: start a scheduled tournament right away (adds its configured computer players). */
export async function startNow(tid: string) {
  return tx(async (c) => {
    const t = (await c.query(`select * from tournaments where id = $1 for update`, [tid])).rows[0] as TournamentRow;
    if (!t || t.status !== 'registering') throw new HttpError(400, 'Only tournaments that are still registering can be started');
    const humans = (await c.query(`select count(*)::int as n from tournament_entries where tournament_id = $1 and user_id is not null`, [tid])).rows[0].n;
    if (!humans) throw new HttpError(400, 'At least one person must be registered');
    await startTournament(c, t, Date.now());
    return { ok: true };
  });
}

export async function cancelTournament(tid: string) {
  return tx(async (c) => {
    const t = (await c.query(`select * from tournaments where id = $1 for update`, [tid])).rows[0] as TournamentRow;
    if (!t) throw new HttpError(404, 'Tournament not found');
    if (t.status === 'complete' || t.status === 'cancelled') throw new HttpError(400, 'Already finished');
    const entries = (await c.query(`select * from tournament_entries where tournament_id = $1 and user_id is not null and place is null`, [tid])).rows;
    for (const e of entries) if (Number(t.buy_in) > 0) await adjust(c, e.user_id, 'GC', Number(t.buy_in), 'tournament_refund', t.id, `${t.name} cancelled`);
    await c.query(`update tournaments set status = 'cancelled', ended_at = now() where id = $1`, [tid]);
    await c.query(`update poker_tables set status = 'closed', due_at = null where tournament_id = $1`, [tid]);
    return { refunded: entries.length };
  });
}

/** Housekeeping: schedule recurring events, start due tournaments, advance idle ones. */
export async function maintain() {
  const now = Date.now();
  const due = await tx(async (c) => {
    const lock = (await c.query(`select pg_try_advisory_xact_lock(424242) as ok`)).rows[0].ok;
    if (!lock) return [] as string[];
    const settings = await getSettings(c);
    for (const s of settings.mttSchedule) {
      const exists = (await c.query(`select 1 from tournaments where kind = 'mtt' and name = $1 and status = 'registering'`, [s.name])).rows[0];
      if (exists) continue;
      const step = s.everyHours * 3600000;
      let start = Math.ceil((now + 60000) / step) * step;
      if (start - now < 10 * 60000 && s.everyHours <= 1) start += step;
      await createTournament(c, {
        kind: 'mtt', name: s.name, variant: s.variant, buyIn: s.buyIn, startingStack: s.startingStack, seatsPerTable: 6,
        maxPlayers: s.maxPlayers, minPlayers: 2, botFill: s.botFill, levelMinutes: s.levelMinutes, guarantee: s.guarantee,
        lateRegLevels: s.lateRegLevels, startAt: new Date(start),
      });
    }
    const toStart = (await c.query(`select * from tournaments where status = 'registering' and kind = 'mtt' and start_at <= now() for update skip locked`)).rows;
    for (const t of toStart) await startTournament(c, t, now);
    const sngs = (await c.query(
      `select t.*, st.bot_fill_seconds from tournaments t join sng_templates st on st.id = t.template_id
        where t.status = 'registering' and t.kind = 'sng' and t.first_reg_at is not null
          and t.first_reg_at + (st.bot_fill_seconds || ' seconds')::interval <= now() for update of t skip locked`)).rows;
    for (const t of sngs) await startTournament(c, { ...t, bot_fill: t.max_players }, now);
    const running = (await c.query(
      `select distinct tournament_id from poker_tables where status = 'open' and tournament_id is not null and due_at < now() - interval '3 seconds'`)).rows;
    return running.map((r: any) => r.tournament_id as string);
  });
  for (const tid of due) {
    try { await tickTournament(tid); } catch (e) { console.error('tick', tid, e); }
  }
}

/** Find or create the open Sit & Go for a template, then register. */
export async function registerSng(templateId: string, user: { id: string; username: string }) {
  const tid = await tx(async (c) => {
    const tpl = (await c.query(`select * from sng_templates where id = $1 and active for update`, [templateId])).rows[0];
    if (!tpl) throw new HttpError(404, 'Sit & Go not found');
    let t = (await c.query(`select * from tournaments where template_id = $1 and status = 'registering' order by created_at limit 1`, [templateId])).rows[0];
    if (t) {
      const mine = (await c.query(`select 1 from tournament_entries where tournament_id = $1 and user_id = $2`, [t.id, user.id])).rows[0];
      if (mine) throw new HttpError(400, 'You are already registered for this Sit & Go');
    }
    if (!t) {
      t = await createTournament(c, {
        kind: 'sng', name: tpl.name, variant: tpl.variant, buyIn: Number(tpl.buy_in), startingStack: tpl.starting_stack,
        seatsPerTable: tpl.seats, maxPlayers: tpl.seats, minPlayers: tpl.seats, botFill: tpl.seats, levelMinutes: Number(tpl.level_minutes),
        guarantee: Number(tpl.buy_in) * tpl.seats, templateId: tpl.id, speed: 'turbo',
      });
    }
    return t.id as string;
  });
  await register(tid, user);
  return tid;
}

export async function tournamentView(tid: string, userId: string | null) {
  const t = await one<TournamentRow>(`select * from tournaments where id = $1`, [tid]);
  if (!t) throw new HttpError(404, 'Tournament not found');
  const entries = await q(
    `select e.id, e.user_id, coalesce(u.username, e.bot_name) as name, (e.user_id is null) as is_bot, e.place, e.prize, e.table_id
       from tournament_entries e left join users u on u.id = e.user_id where tournament_id = $1 order by e.place nulls first, e.id`, [tid]);
  const tables = await q<TableRow>(`select id, name, state, status from poker_tables where tournament_id = $1 order by id`, [tid]);
  const stacks = new Map<string, number>();
  for (const tb of tables) if (tb.status === 'open') for (const s of tb.state.seats) if (s.playerId) stacks.set(s.playerId, s.stack + (tb.state.hand && tb.state.hand.street !== 'complete' ? s.total : 0));
  const total = entries.length;
  const humans = entries.filter((e: any) => !e.is_bot).length;
  const pool = t.status === 'registering' ? prizePoolFor(t, humans) : Number(t.prize_pool);
  const startedAt = t.started_at ? new Date(t.started_at).getTime() : null;
  const levelMs = Number(t.level_minutes) * 60000;
  const levelIdx = startedAt ? Math.min(t.levels.length - 1, Math.floor((Date.now() - startedAt) / levelMs)) : 0;
  const me = userId ? entries.find((e: any) => e.user_id === userId) : null;
  return {
    id: t.id, kind: t.kind, name: t.name, variant: t.variant, buyIn: Number(t.buy_in), startingStack: t.starting_stack,
    status: t.status, startAt: t.start_at, startedAt: t.started_at, endedAt: t.ended_at, maxPlayers: t.max_players, seatsPerTable: t.seats_per_table,
    levelMinutes: Number(t.level_minutes), levels: t.levels, level: levelIdx + 1, nextLevelAt: startedAt ? startedAt + (levelIdx + 1) * levelMs : null,
    lateRegOpen: t.status === 'running' && t.kind === 'mtt' && levelIdx < t.late_reg_levels,
    lateRegLevels: t.late_reg_levels, guarantee: Number(t.guarantee), prizePool: pool,
    payouts: payouts(pool, Math.max(total, t.kind === 'sng' ? t.max_players : total), t.payout_pct),
    entrants: total, humans, remaining: entries.filter((e: any) => e.place === null).length,
    entries: entries.map((e: any) => ({ name: e.name, isBot: e.is_bot, place: e.place, prize: Number(e.prize), tableId: e.table_id, isMe: e.user_id === userId,
      stack: e.place === null ? stacks.get(e.user_id ?? `bot:${e.id}`) ?? null : null })),
    tables: tables.filter((x) => x.status === 'open').map((x) => ({ id: x.id, name: x.name, players: x.state.seats.filter((s) => s.playerId).length })),
    me: me ? { registered: true, place: me.place, prize: Number(me.prize), tableId: me.table_id } : null,
    serverNow: Date.now(),
  };
}

export { currentLevel };
