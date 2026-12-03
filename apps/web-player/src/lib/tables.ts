import { randomUUID } from 'crypto';
import { one, q, tx, Tx } from './db';
import { HttpError } from './http';
import { adjust, chipsToCurrency } from './wallet';
import { scEligible } from './settings';
import {
  applyAction, ActionType, dueAt, EngineEvent, legalActions, seatPlayer, standUp, tick, TableState, createTable, clearSeat,
  potTotal, currentLevel,
} from '../engine/game';
import { decideBot, BOT_NAMES } from '../engine/bot';
import { betweenHands } from '../engine/tournament';
import type { Variant } from '../engine/evaluate';

export interface TableRow {
  id: string; kind: 'cash' | 'sng' | 'mtt'; name: string; variant: Variant; currency: 'GC' | 'SC' | 'CHIPS';
  config: CashConfig; state: TableState; version: number; due_at: string | null; tournament_id: string | null; status: string;
}

export interface CashConfig { minBuyIn?: number; maxBuyIn?: number; bots?: number; description?: string; featured?: boolean }

const ms = (d: string | Date | null) => (d ? new Date(d).getTime() : null);

export async function lockTable(c: Tx, id: string): Promise<TableRow> {
  const r = await c.query(`select * from poker_tables where id = $1 for update`, [id]);
  if (!r.rows[0]) throw new HttpError(404, 'Table not found');
  return r.rows[0];
}

export async function saveTable(c: Tx, row: TableRow, state: TableState) {
  const due = dueAt(state);
  await c.query(
    `update poker_tables set state = $2, version = version + 1, due_at = $3, updated_at = now() where id = $1`,
    [row.id, state, due === null ? null : new Date(due)],
  );
}

/** Keep a few computer players at GC cash tables while at least one person is seated. */
export function manageBots(state: TableState, cfg: CashConfig, now: number) {
  if (state.mode !== 'cash' || state.currency === 'SC') return false;
  const target = cfg.bots ?? 0;
  if (!betweenHands(state)) return false;
  if (state.nextHandAt !== null && now < state.nextHandAt - 500) return false;
  let changed = false;
  const humans = state.seats.filter((s) => s.playerId && !s.isBot && !s.leaving);
  const activeHumans = humans.filter((s) => !s.sittingOut);
  const bots = state.seats.filter((s) => s.playerId && s.isBot);
  if (activeHumans.length === 0) {
    for (const b of bots) { clearSeat(state, b.index); changed = true; }
    return changed;
  }
  const want = Math.max(0, Math.min(target, state.maxSeats - 1 - humans.length));
  if (bots.length > want) {
    for (const b of bots.slice(0, bots.length - want)) { clearSeat(state, b.index); changed = true; }
  } else if (bots.length < want) {
    const taken = new Set(state.seats.filter((s) => s.playerId).map((s) => s.name));
    const names = BOT_NAMES.filter((n) => !taken.has(n)).sort(() => Math.random() - 0.5);
    const empties = state.seats.filter((s) => !s.playerId).sort(() => Math.random() - 0.5);
    for (let k = 0; k < want - bots.length && empties[k]; k++) {
      const bbs = 60 + Math.floor(Math.random() * 90);
      const stack = Math.min(cfg.maxBuyIn ?? bbs * state.bigBlind, bbs * state.bigBlind);
      seatPlayer(state, empties[k].index, { playerId: 'bot:' + randomUUID().slice(0, 8), name: names[k] ?? `Drifter ${k + 1}`, isBot: true, stack }, now);
      changed = true;
    }
  }
  if (changed && state.nextHandAt === null && state.seats.filter((s) => s.playerId && s.stack > 0).length >= 2) state.nextHandAt = now + 1500;
  return changed;
}

/** Persist completed hands and pay cash-outs. */
export async function handleCashEvents(c: Tx, row: TableRow, events: EngineEvent[]) {
  for (const e of events) {
    if (e.type === 'cashout' && !e.playerId.startsWith('bot:')) {
      await adjust(c, e.playerId, row.currency as 'GC' | 'SC', chipsToCurrency(row.currency, e.amount), 'cash_out', row.id, row.name);
    }
    if (e.type === 'hand_complete') await saveHand(c, row, e.record);
  }
}

export async function saveHand(c: Tx, row: TableRow, record: any) {
  const h = await c.query(
    `insert into hands (table_id, hand_no, variant, kind, tournament_id, record) values ($1,$2,$3,$4,$5,$6) returning id`,
    [row.id, record.handNo, record.variant, row.kind, row.tournament_id, record],
  );
  for (const p of record.players) {
    if (p.isBot || String(p.playerId).startsWith('bot:')) continue;
    await c.query(`insert into hand_players (hand_id, user_id, net, currency) values ($1,$2,$3,$4) on conflict do nothing`, [h.rows[0].id, p.playerId, p.net, row.currency]);
  }
}

/** Tick a cash table (tournament tables go through the tournament tick). */
export async function refreshCashTable(id: string) {
  const now = Date.now();
  const peek = await one<TableRow>(`select id, kind, due_at, state, config, status from poker_tables where id = $1`, [id]);
  if (!peek) throw new HttpError(404, 'Table not found');
  if (peek.kind !== 'cash' || peek.status !== 'open') return;
  const due = ms(peek.due_at);
  const needsBots = betweenHands(peek.state) && peek.state.seats.some((s) => s.playerId && !s.isBot);
  if ((due === null || due > now) && !needsBots) return;
  await tx(async (c) => {
    const row = await lockTable(c, id);
    const state = row.state;
    const events: EngineEvent[] = [];
    let changed = manageBots(state, row.config, now);
    changed = tick(state, now, events, (t, i) => decideBot(t, i)) || changed;
    changed = manageBots(state, row.config, now) || changed;
    if (changed) {
      await handleCashEvents(c, row, events);
      await saveTable(c, row, state);
    }
  });
}

export async function getTableRow(id: string) {
  return one<TableRow>(`select * from poker_tables where id = $1`, [id]);
}

export function seatOf(state: TableState, userId: string) {
  return state.seats.find((s) => s.playerId === userId) ?? null;
}

/** What one viewer is allowed to see. */
export function viewFor(row: TableRow, userId: string | null, extra: any = {}) {
  const t = row.state;
  const h = t.hand;
  const done = !h || h.street === 'complete';
  const me = userId ? seatOf(t, userId) : null;
  const pot = h ? potTotal(t) : 0;
  const committedNow = t.seats.reduce((a, s) => a + (done ? 0 : s.committed), 0);
  return {
    id: row.id, name: row.name, kind: row.kind, variant: row.variant, currency: row.currency, tournamentId: row.tournament_id,
    status: row.status, version: row.version,
    maxSeats: t.maxSeats, sb: t.smallBlind, bb: t.bigBlind, ante: t.ante, actionMs: t.actionMs,
    minBuyIn: row.config?.minBuyIn ?? null, maxBuyIn: row.config?.maxBuyIn ?? null,
    button: t.button,
    serverNow: Date.now(),
    nextHandAt: t.nextHandAt,
    clock: t.clock ? currentLevel(t, Date.now()) : null,
    seats: t.seats.map((s) => {
      const isMe = !!me && s.index === me.index;
      const reveal = isMe || (h && h.showdown && done && s.showCards);
      return {
        index: s.index, occupied: !!s.playerId, name: s.name, isBot: s.isBot, stack: s.stack,
        committed: done ? 0 : s.committed, folded: s.folded, allIn: s.allIn, sittingOut: s.sittingOut, inHand: s.inHand,
        leaving: s.leaving, lastAction: s.lastAction, isMe,
        cards: s.inHand && reveal ? s.cards : null,
        cardCount: s.inHand && !s.folded ? s.cards.length : 0,
      };
    }),
    hand: h ? {
      no: h.no, street: h.street, board: h.board, pot, potBeforeStreet: pot - committedNow, toAct: h.toAct, deadline: h.deadline,
      currentBet: h.currentBet, dealer: h.dealer, sbSeat: h.sbSeat, bbSeat: h.bbSeat, showdown: h.showdown,
      pots: done ? h.pots : null, log: h.log.slice(-40),
    } : null,
    me: me ? {
      seat: me.index, stack: me.stack, sittingOut: me.sittingOut, inHand: me.inHand, leaving: me.leaving,
      legal: h && !done && h.toAct === me.index ? legalActions(t, me.index) : null,
    } : null,
    ...extra,
  };
}

// ---------- Player commands on cash tables ----------

export async function sitDown(id: string, user: { id: string; username: string; state: string }, seatIndex: number, buyIn: number) {
  const eligibleSC = await scEligible(user);
  return tx(async (c) => {
    const row = await lockTable(c, id);
    if (row.kind !== 'cash' || row.status !== 'open') throw new HttpError(400, 'This table is not open for seating');
    if (row.currency === 'SC' && !eligibleSC) throw new HttpError(403, 'Sweeps Coins tables are not available in your state');
    const t = row.state;
    if (seatOf(t, user.id)) throw new HttpError(400, 'You already have a seat here');
    const seat = t.seats[seatIndex];
    if (!seat) throw new HttpError(400, 'Pick a seat');
    if (seat.playerId) {
      if (!seat.isBot || !betweenHands(t)) throw new HttpError(409, 'That seat is taken');
      clearSeat(t, seatIndex); // a computer player gives up the seat between hands
    }
    const min = row.config.minBuyIn ?? t.bigBlind * 40;
    const max = row.config.maxBuyIn ?? t.bigBlind * 200;
    const amt = Math.floor(buyIn);
    if (!(amt >= min && amt <= max)) throw new HttpError(400, `Buy-in must be between ${fmt(row.currency, min)} and ${fmt(row.currency, max)}`);
    await adjust(c, user.id, row.currency as 'GC' | 'SC', -chipsToCurrency(row.currency, amt), 'buy_in', row.id, row.name);
    seatPlayer(t, seatIndex, { playerId: user.id, name: user.username, isBot: false, stack: amt }, Date.now());
    manageBots(t, row.config, Date.now());
    await saveTable(c, row, t);
    return { ok: true };
  });
}

export async function playerCommand(id: string, userId: string, cmd: { type: string; amount?: number }) {
  return tx(async (c) => {
    const pre = await c.query(`select tournament_id from poker_tables where id = $1`, [id]);
    if (!pre.rows[0]) throw new HttpError(404, 'Table not found');
    const tid = pre.rows[0].tournament_id;
    let tour: any = null;
    if (tid) tour = (await c.query(`select * from tournaments where id = $1 for update`, [tid])).rows[0];
    const row = await lockTable(c, id);
    const t = row.state;
    const me = seatOf(t, userId);
    if (!me) throw new HttpError(400, 'You are not seated at this table');
    const now = Date.now();
    const events: EngineEvent[] = [];
    switch (cmd.type) {
      case 'fold': case 'check': case 'call': case 'raise':
        applyAction(t, me.index, { type: cmd.type as ActionType, amount: cmd.amount }, now, events);
        break;
      case 'sitout':
        me.sittingOut = true; me.sitOutAt = now;
        break;
      case 'back':
        me.sittingOut = false; me.timeouts = 0; me.sitOutAt = null;
        if (t.nextHandAt === null && betweenHands(t)) t.nextHandAt = now + 1500;
        break;
      case 'leave':
        if (row.kind !== 'cash') throw new HttpError(400, 'You cannot leave a tournament table. Sit out instead.');
        standUp(t, me.index, now, events);
        break;
      case 'rebuy': {
        if (row.kind !== 'cash') throw new HttpError(400, 'Rebuys are not available in tournaments');
        if (me.inHand && t.hand && t.hand.street !== 'complete') throw new HttpError(400, 'You can add chips between hands');
        const max = row.config.maxBuyIn ?? t.bigBlind * 200;
        const amt = Math.floor(Number(cmd.amount));
        if (!(amt > 0) || me.stack + amt > max) throw new HttpError(400, `You can top up to a maximum of ${fmt(row.currency, max)}`);
        await adjust(c, userId, row.currency as 'GC' | 'SC', -chipsToCurrency(row.currency, amt), 'top_up', row.id, row.name);
        me.stack += amt; me.sittingOut = false; me.sitOutAt = null; me.timeouts = 0;
        if (t.nextHandAt === null && betweenHands(t)) t.nextHandAt = now + 1500;
        break;
      }
      default:
        throw new HttpError(400, 'Unknown command');
    }
    if (row.kind === 'cash') {
      manageBots(t, row.config, now);
      await handleCashEvents(c, row, events);
    } else {
      const { handleTournamentEvents } = await import('./tournaments');
      await handleTournamentEvents(c, tour, row, events, now);
    }
    await saveTable(c, row, t);
    return { ok: true };
  });
}

export function fmt(currency: string, chips: number) {
  if (currency === 'SC') return `${(chips / 100).toFixed(2)} SC`;
  if (currency === 'GC') return `${chips.toLocaleString('en-US')} GC`;
  return chips.toLocaleString('en-US');
}

export async function createCashTable(opts: {
  name: string; variant: Variant; currency: 'GC' | 'SC'; maxSeats: number; sb: number; bb: number;
  minBuyIn: number; maxBuyIn: number; bots: number; description?: string; sort?: number; id?: string; actionSeconds?: number;
}) {
  const id = opts.id ?? `${opts.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${randomUUID().slice(0, 4)}`;
  const state = createTable({
    id, name: opts.name, variant: opts.variant, mode: 'cash', currency: opts.currency, maxSeats: opts.maxSeats,
    smallBlind: opts.sb, bigBlind: opts.bb, actionMs: (opts.actionSeconds ?? 25) * 1000,
  });
  await q(
    `insert into poker_tables (id, kind, name, variant, currency, config, state, sort) values ($1,'cash',$2,$3,$4,$5,$6,$7) on conflict (id) do nothing`,
    [id, opts.name, opts.variant, opts.currency, { minBuyIn: opts.minBuyIn, maxBuyIn: opts.maxBuyIn, bots: opts.currency === 'SC' ? 0 : opts.bots, description: opts.description }, state, opts.sort ?? 0],
  );
  return id;
}
