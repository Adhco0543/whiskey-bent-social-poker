import { Card, newDeck, shuffle } from './cards';
import { bestHand, Variant } from './evaluate';

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'complete';
export type Mode = 'cash' | 'sng' | 'mtt';
export type ActionType = 'fold' | 'check' | 'call' | 'raise';

export interface Seat {
  index: number;
  playerId: string | null; // user id, or "bot:<name>"
  name: string;
  isBot: boolean;
  stack: number;
  cards: Card[];
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  committed: number; // this street
  total: number; // this hand
  acted: boolean;
  actedAtRaise: number;
  sittingOut: boolean;
  timeouts: number;
  leaving: boolean;
  showCards: boolean;
  lastAction: string | null;
  startStack: number;
  joinedAt: number;
  sitOutAt: number | null;
}

export interface LogEntry { t: number; seat: number | null; name: string; text: string; street: Street }

export interface PotResult { amount: number; returned?: boolean; winners: { seat: number; name: string; amount: number; hand: string | null }[] }

export interface Hand {
  no: number;
  street: Street;
  board: Card[];
  deck: Card[];
  toAct: number | null;
  currentBet: number;
  minRaise: number;
  fullRaises: number;
  deadline: number;
  dealer: number;
  sbSeat: number;
  bbSeat: number;
  sb: number;
  bb: number;
  ante: number;
  startedAt: number;
  endedAt: number | null;
  log: LogEntry[];
  pots: PotResult[] | null;
  showdown: boolean;
}

export interface TourneyClock {
  startedAt: number;
  levelMs: number;
  levels: { sb: number; bb: number; ante: number }[];
}

export interface TableState {
  id: string;
  name: string;
  variant: Variant;
  mode: Mode;
  currency: 'GC' | 'SC' | 'CHIPS';
  maxSeats: number;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  actionMs: number;
  seats: Seat[];
  button: number;
  hand: Hand | null;
  handCount: number;
  nextHandAt: number | null;
  clock: TourneyClock | null;
  paused: boolean;
}

export type EngineEvent =
  | { type: 'cashout'; playerId: string; amount: number; seat: number }
  | { type: 'hand_complete'; record: HandRecord }
  | { type: 'bust'; playerId: string; seat: number; startStack: number; name: string }
  | { type: 'level_up'; level: number };

export interface HandRecord {
  tableId: string;
  tableName: string;
  handNo: number;
  variant: Variant;
  mode: Mode;
  currency: string;
  sb: number;
  bb: number;
  ante: number;
  dealer: number;
  board: Card[];
  players: { seat: number; playerId: string; name: string; isBot: boolean; cards: Card[]; shown: boolean; startStack: number; endStack: number; net: number }[];
  pots: PotResult[];
  log: LogEntry[];
  startedAt: number;
  endedAt: number;
}

export interface Legal {
  canFold: boolean;
  canCheck: boolean;
  toCall: number;
  canCall: boolean;
  canRaise: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
  pot: number;
}

export const BOT_DELAY = { min: 900, max: 2200 };
export const SHOWDOWN_PAUSE = 6000;
export const FOLD_WIN_PAUSE = 2800;
export const SIT_OUT_LIMIT_MS = 10 * 60 * 1000;

export function emptySeat(index: number): Seat {
  return {
    index, playerId: null, name: '', isBot: false, stack: 0, cards: [], inHand: false, folded: false,
    allIn: false, committed: 0, total: 0, acted: false, actedAtRaise: -1, sittingOut: false, timeouts: 0,
    leaving: false, showCards: false, lastAction: null, startStack: 0, joinedAt: 0, sitOutAt: null,
  };
}

export function createTable(opts: {
  id: string; name: string; variant: Variant; mode: Mode; currency: TableState['currency'];
  maxSeats: number; smallBlind: number; bigBlind: number; ante?: number; actionMs?: number; clock?: TourneyClock | null;
}): TableState {
  return {
    id: opts.id, name: opts.name, variant: opts.variant, mode: opts.mode, currency: opts.currency,
    maxSeats: opts.maxSeats, smallBlind: opts.smallBlind, bigBlind: opts.bigBlind, ante: opts.ante ?? 0,
    actionMs: opts.actionMs ?? 25000,
    seats: Array.from({ length: opts.maxSeats }, (_, i) => emptySeat(i)),
    button: -1, hand: null, handCount: 0, nextHandAt: null, clock: opts.clock ?? null, paused: false,
  };
}

export function seatPlayer(t: TableState, index: number, p: { playerId: string; name: string; isBot: boolean; stack: number }, now: number) {
  const s = t.seats[index];
  if (!s || s.playerId) throw new Error('Seat is taken');
  Object.assign(s, emptySeat(index), { playerId: p.playerId, name: p.name, isBot: p.isBot, stack: p.stack, joinedAt: now });
  if (!t.hand || t.hand.street === 'complete') {
    if (t.nextHandAt === null) t.nextHandAt = now + 1500;
  }
}

export function clearSeat(t: TableState, index: number) {
  t.seats[index] = emptySeat(index);
}

export const occupied = (t: TableState) => t.seats.filter((s) => s.playerId);
const canAct = (s: Seat) => s.inHand && !s.folded && !s.allIn;
const live = (s: Seat) => s.inHand && !s.folded;

export function potTotal(t: TableState) {
  return t.seats.reduce((a, s) => a + s.total, 0);
}

function nextIndex(t: TableState, from: number, pred: (s: Seat) => boolean): number {
  const n = t.seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (((from + k) % n) + n) % n;
    if (pred(t.seats[i])) return i;
  }
  return -1;
}

function log(t: TableState, seat: number | null, text: string, now: number) {
  const h = t.hand!;
  h.log.push({ t: now, seat, name: seat === null ? '' : t.seats[seat].name, text, street: h.street });
}

function commit(t: TableState, i: number, amount: number) {
  const s = t.seats[i];
  const a = Math.max(0, Math.min(amount, s.stack));
  s.stack -= a;
  s.committed += a;
  s.total += a;
  if (s.stack === 0) s.allIn = true;
  return a;
}

function botDelay(rng: () => number) {
  return Math.round(BOT_DELAY.min + rng() * (BOT_DELAY.max - BOT_DELAY.min));
}

export function currentLevel(t: TableState, now: number) {
  if (!t.clock) return null;
  const idx = Math.min(t.clock.levels.length - 1, Math.max(0, Math.floor((now - t.clock.startedAt) / t.clock.levelMs)));
  return { index: idx, ...t.clock.levels[idx], nextAt: t.clock.startedAt + (idx + 1) * t.clock.levelMs };
}

/** Start a new hand if possible. */
export function startHand(t: TableState, now: number, events: EngineEvent[], rng: () => number = Math.random): boolean {
  // Between-hand cleanup
  for (const s of t.seats) {
    if (!s.playerId) continue;
    if (s.leaving) {
      if (!s.isBot && t.mode === 'cash' && s.stack > 0) events.push({ type: 'cashout', playerId: s.playerId, amount: s.stack, seat: s.index });
      clearSeat(t, s.index);
      continue;
    }
    if (s.stack <= 0 && t.mode === 'cash') {
      if (s.isBot) { clearSeat(t, s.index); continue; }
      if (!s.sittingOut) { s.sittingOut = true; s.sitOutAt = now; }
    }
    if (t.mode === 'cash' && s.sittingOut && !s.isBot) {
      if (s.sitOutAt === null) s.sitOutAt = now;
      if (now - s.sitOutAt > SIT_OUT_LIMIT_MS) {
        if (s.stack > 0) events.push({ type: 'cashout', playerId: s.playerId, amount: s.stack, seat: s.index });
        clearSeat(t, s.index);
        continue;
      }
    }
  }
  t.nextHandAt = null;
  if (t.paused) { t.hand = null; return false; }

  if (t.clock) {
    const lvl = currentLevel(t, now)!;
    if (lvl.bb !== t.bigBlind) events.push({ type: 'level_up', level: lvl.index + 1 });
    t.smallBlind = lvl.sb; t.bigBlind = lvl.bb; t.ante = lvl.ante;
  }

  const tourney = t.mode !== 'cash';
  const dealt = (s: Seat) => !!s.playerId && s.stack > 0 && (tourney || !s.sittingOut);
  const players = t.seats.filter(dealt);
  if (players.length < 2) { t.hand = null; return false; }

  for (const s of t.seats) {
    Object.assign(s, { cards: [], inHand: false, folded: false, allIn: false, committed: 0, total: 0, acted: false, actedAtRaise: -1, showCards: false, lastAction: null });
    if (dealt(s)) { s.inHand = true; s.startStack = s.stack; }
  }

  const button = nextIndex(t, t.button < 0 ? Math.floor(rng() * t.seats.length) - 1 : t.button, dealt);
  t.button = button;
  const headsUp = players.length === 2;
  const sbSeat = headsUp ? button : nextIndex(t, button, (s) => s.inHand);
  const bbSeat = nextIndex(t, sbSeat, (s) => s.inHand);

  t.handCount += 1;
  const deck = shuffle(newDeck());
  t.hand = {
    no: t.handCount, street: 'preflop', board: [], deck, toAct: null, currentBet: t.bigBlind,
    minRaise: t.bigBlind, fullRaises: 0, deadline: 0, dealer: button, sbSeat, bbSeat,
    sb: t.smallBlind, bb: t.bigBlind, ante: t.ante, startedAt: now, endedAt: null, log: [], pots: null, showdown: false,
  };
  log(t, null, `Hand #${t.handCount} — ${t.variant === 'PLO' ? 'Pot-Limit Omaha' : "No-Limit Hold'em"} ${t.smallBlind}/${t.bigBlind}${t.ante ? ` ante ${t.ante}` : ''}`, now);

  if (t.ante > 0) {
    for (const s of t.seats) if (s.inHand) {
      const a = commit(t, s.index, t.ante);
      s.committed = 0; // antes are dead money, not part of the street bet
      log(t, s.index, `posts ante ${a}`, now);
    }
  }
  const sbAmt = commit(t, sbSeat, t.smallBlind);
  log(t, sbSeat, `posts small blind ${sbAmt}`, now);
  t.seats[sbSeat].lastAction = `SB ${sbAmt}`;
  const bbAmt = commit(t, bbSeat, t.bigBlind);
  log(t, bbSeat, `posts big blind ${bbAmt}`, now);
  t.seats[bbSeat].lastAction = `BB ${bbAmt}`;

  const holeCount = t.variant === 'PLO' ? 4 : 2;
  for (let c = 0; c < holeCount; c++) {
    let i = sbSeat;
    for (let k = 0; k < players.length; k++) {
      t.seats[i].cards.push(deck.pop()!);
      i = nextIndex(t, i, (s) => s.inHand);
    }
  }

  const first = nextIndex(t, bbSeat, canAct);
  setTurn(t, first === -1 ? null : first, now, rng);
  // If nobody (or only one player facing no bet) can act, run it out.
  maybeFinishRound(t, now, events, rng, first === -1 ? null : first, true);
  return true;
}

function setTurn(t: TableState, seat: number | null, now: number, rng: () => number) {
  const h = t.hand!;
  h.toAct = seat;
  if (seat === null) return;
  const s = t.seats[seat];
  if (s.isBot) h.deadline = now + botDelay(rng);
  else if (s.sittingOut || s.leaving) h.deadline = now + 600;
  else h.deadline = now + t.actionMs;
}

export function legalActions(t: TableState, i: number): Legal {
  const h = t.hand!;
  const s = t.seats[i];
  const toCall = Math.max(0, h.currentBet - s.committed);
  const pot = potTotal(t);
  const othersCanAct = t.seats.some((o) => o.index !== i && canAct(o));
  const reopened = s.actedAtRaise === -1 || s.actedAtRaise < h.fullRaises;
  const allInTo = s.stack + s.committed;
  const canRaise = s.stack > toCall && othersCanAct && reopened;
  let minRaiseTo = h.currentBet + h.minRaise;
  let maxRaiseTo = allInTo;
  if (t.variant === 'PLO') maxRaiseTo = Math.min(allInTo, h.currentBet + pot + toCall);
  if (minRaiseTo > allInTo) minRaiseTo = allInTo;
  if (maxRaiseTo < minRaiseTo) maxRaiseTo = minRaiseTo;
  return {
    canFold: true,
    canCheck: toCall === 0,
    toCall: Math.min(toCall, s.stack),
    canCall: toCall > 0,
    canRaise,
    minRaiseTo,
    maxRaiseTo,
    pot,
  };
}

export class ActionError extends Error { name = 'ActionError'; }

export function applyAction(
  t: TableState, i: number, action: { type: ActionType; amount?: number }, now: number,
  events: EngineEvent[], rng: () => number = Math.random,
) {
  const h = t.hand;
  if (!h || h.street === 'complete' || h.street === 'showdown') throw new ActionError('No hand in progress');
  if (h.toAct !== i) throw new ActionError('It is not your turn');
  const s = t.seats[i];
  const L = legalActions(t, i);
  switch (action.type) {
    case 'fold':
      s.folded = true;
      s.lastAction = 'Fold';
      log(t, i, 'folds', now);
      break;
    case 'check':
      if (!L.canCheck) throw new ActionError('You cannot check facing a bet');
      s.lastAction = 'Check';
      log(t, i, 'checks', now);
      break;
    case 'call': {
      if (!L.canCall) throw new ActionError('There is nothing to call');
      const a = commit(t, i, L.toCall);
      s.lastAction = s.allIn ? `All-in ${s.committed}` : `Call ${a}`;
      log(t, i, s.allIn ? `calls ${a} and is all-in` : `calls ${a}`, now);
      break;
    }
    case 'raise': {
      if (!L.canRaise) throw new ActionError('Raising is not allowed right now');
      const allInTo = s.stack + s.committed;
      let to = Math.floor(Number(action.amount));
      if (!Number.isFinite(to)) throw new ActionError('Enter a raise amount');
      if (to > L.maxRaiseTo) throw new ActionError(`Maximum is ${L.maxRaiseTo}`);
      if (to < L.minRaiseTo && to !== allInTo) throw new ActionError(`Minimum is ${L.minRaiseTo}`);
      if (to <= h.currentBet) throw new ActionError('Raise must exceed the current bet');
      const wasBet = h.currentBet === 0;
      const size = to - h.currentBet;
      commit(t, i, to - s.committed);
      if (size >= h.minRaise) {
        h.minRaise = size;
        h.fullRaises += 1;
      }
      h.currentBet = to;
      for (const o of t.seats) if (o.index !== i && canAct(o)) o.acted = false;
      s.lastAction = s.allIn ? `All-in ${to}` : `${wasBet ? 'Bet' : 'Raise'} ${to}`;
      log(t, i, s.allIn ? `${wasBet ? 'bets' : 'raises to'} ${to} and is all-in` : wasBet ? `bets ${to}` : `raises to ${to}`, now);
      break;
    }
    default:
      throw new ActionError('Unknown action');
  }
  s.acted = true;
  s.actedAtRaise = h.fullRaises;
  if (!s.isBot && !(action as any).auto) s.timeouts = 0;
  maybeFinishRound(t, now, events, rng, i, false);
}

function maybeFinishRound(t: TableState, now: number, events: EngineEvent[], rng: () => number, from: number | null, starting: boolean) {
  const h = t.hand!;
  const remaining = t.seats.filter(live);
  if (remaining.length === 1) return awardUncontested(t, remaining[0].index, now, events);

  const actors = t.seats.filter(canAct);
  const pending = actors.filter((s) => !s.acted || s.committed < h.currentBet);
  if (pending.length > 0) {
    if (starting && h.toAct !== null) return;
    const next = nextIndex(t, from ?? h.dealer, (s) => canAct(s) && (!s.acted || s.committed < h.currentBet));
    setTurn(t, next, now, rng);
    return;
  }
  // Betting round complete
  nextStreet(t, now, events, rng);
}

function dealBoard(t: TableState, n: number) {
  const h = t.hand!;
  h.deck.pop(); // burn
  for (let k = 0; k < n; k++) h.board.push(h.deck.pop()!);
}

function nextStreet(t: TableState, now: number, events: EngineEvent[], rng: () => number) {
  const h = t.hand!;
  for (const s of t.seats) { s.committed = 0; s.acted = false; s.actedAtRaise = -1; if (live(s) && !s.allIn) s.lastAction = null; }
  h.currentBet = 0;
  h.minRaise = h.bb;
  h.fullRaises = 0;
  const order: Street[] = ['preflop', 'flop', 'turn', 'river', 'showdown'];
  const next = order[order.indexOf(h.street) + 1];
  if (next === 'showdown') return showdown(t, now, events);
  h.street = next;
  dealBoard(t, next === 'flop' ? 3 : 1);
  log(t, null, `${next[0].toUpperCase() + next.slice(1)}: ${h.board.join(' ')}`, now);
  const actors = t.seats.filter(canAct);
  if (actors.length < 2) {
    // All-in: run out the board
    while (h.board.length < 5) {
      const st = h.board.length === 3 ? 'turn' : 'river';
      h.street = st as Street;
      dealBoard(t, 1);
      log(t, null, `${st[0].toUpperCase() + st.slice(1)}: ${h.board.join(' ')}`, now);
    }
    return showdown(t, now, events);
  }
  setTurn(t, nextIndex(t, h.dealer, canAct), now, rng);
}

function awardUncontested(t: TableState, winner: number, now: number, events: EngineEvent[]) {
  const h = t.hand!;
  const amount = potTotal(t);
  const w = t.seats[winner];
  w.stack += amount;
  h.pots = [{ amount, winners: [{ seat: winner, name: w.name, amount, hand: null }] }];
  log(t, winner, `wins ${amount}`, now);
  w.lastAction = `Wins ${amount}`;
  endHand(t, now, events, FOLD_WIN_PAUSE);
}

function showdown(t: TableState, now: number, events: EngineEvent[]) {
  const h = t.hand!;
  h.street = 'showdown';
  h.showdown = true;
  const contributors = t.seats.filter((s) => s.total > 0);
  const levels = [...new Set(contributors.map((s) => s.total))].sort((a, b) => a - b);
  const pots: { amount: number; eligible: number[] }[] = [];
  let prev = 0;
  for (const lvl of levels) {
    let amount = 0;
    for (const s of contributors) amount += Math.max(0, Math.min(s.total, lvl) - prev);
    const eligible = t.seats.filter((s) => live(s) && s.total >= lvl).map((s) => s.index);
    prev = lvl;
    if (amount === 0) continue;
    const last = pots[pots.length - 1];
    if (eligible.length === 0 && last) { last.amount += amount; continue; }
    if (last && last.eligible.join(',') === eligible.join(',')) last.amount += amount;
    else pots.push({ amount, eligible });
  }
  const scores = new Map<number, ReturnType<typeof bestHand>>();
  for (const s of t.seats.filter(live)) scores.set(s.index, bestHand(t.variant, s.cards, h.board));
  const results: PotResult[] = [];
  pots.forEach((pot, pi) => {
    if (pot.eligible.length === 1) {
      const i = pot.eligible[0];
      t.seats[i].stack += pot.amount;
      const contested = pots.length > 1 && pi > 0;
      results.push({ amount: pot.amount, returned: contested, winners: [{ seat: i, name: t.seats[i].name, amount: pot.amount, hand: contested ? null : scores.get(i)!.name }] });
      if (pi > 0 || pots.length === 1) log(t, i, pi === pots.length - 1 && pi > 0 ? `uncalled ${pot.amount} returned` : `wins ${pot.amount}`, now);
      if (pots.length === 1) t.seats[i].showCards = true;
      return;
    }
    for (const i of pot.eligible) t.seats[i].showCards = true;
    const best = Math.max(...pot.eligible.map((i) => scores.get(i)!.score));
    const winners = pot.eligible.filter((i) => scores.get(i)!.score === best);
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount - share * winners.length;
    // Odd chips go to the first winner(s) left of the button
    const ordered: number[] = [];
    let k = t.hand!.dealer;
    for (let n = 0; n < t.seats.length; n++) { k = (k + 1) % t.seats.length; if (winners.includes(k)) ordered.push(k); }
    const res: PotResult = { amount: pot.amount, winners: [] };
    for (const i of ordered) {
      const amt = share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd--;
      t.seats[i].stack += amt;
      res.winners.push({ seat: i, name: t.seats[i].name, amount: amt, hand: scores.get(i)!.name });
      log(t, i, `wins ${amt}${pots.length > 1 ? (pi === 0 ? ' from the main pot' : ` from side pot ${pi}`) : ''} with ${scores.get(i)!.name}`, now);
    }
    results.push(res);
  });
  for (const s of t.seats.filter(live)) if (s.showCards) log(t, s.index, `shows ${s.cards.join(' ')} (${scores.get(s.index)!.name})`, now);
  for (const r of results) if (!r.returned) for (const w of r.winners) t.seats[w.seat].lastAction = `Wins ${w.amount}`;
  h.pots = results;
  endHand(t, now, events, SHOWDOWN_PAUSE);
}

function endHand(t: TableState, now: number, events: EngineEvent[], pause: number) {
  const h = t.hand!;
  h.street = 'complete';
  h.toAct = null;
  h.endedAt = now;
  t.nextHandAt = now + pause;
  const record: HandRecord = {
    tableId: t.id, tableName: t.name, handNo: h.no, variant: t.variant, mode: t.mode, currency: t.currency,
    sb: h.sb, bb: h.bb, ante: h.ante, dealer: h.dealer, board: h.board.slice(),
    players: t.seats.filter((s) => s.inHand).map((s) => ({
      seat: s.index, playerId: s.playerId!, name: s.name, isBot: s.isBot, cards: s.cards.slice(), shown: s.showCards,
      startStack: s.startStack, endStack: s.stack, net: s.stack - s.startStack,
    })),
    pots: h.pots ?? [], log: h.log.slice(), startedAt: h.startedAt, endedAt: now,
  };
  events.push({ type: 'hand_complete', record });
  if (t.mode !== 'cash') {
    const busted = t.seats.filter((s) => s.inHand && s.stack === 0).sort((a, b) => a.startStack - b.startStack);
    for (const s of busted) events.push({ type: 'bust', playerId: s.playerId!, seat: s.index, startStack: s.startStack, name: s.name });
  }
}

/**
 * Advance timers: bot turns, human timeouts, and the next deal.
 * Safe to call as often as you like.
 */
export function tick(
  t: TableState, now: number, events: EngineEvent[],
  decideBot: (t: TableState, seat: number) => { type: ActionType; amount?: number },
  rng: () => number = Math.random,
): boolean {
  let changed = false;
  for (let guard = 0; guard < 200; guard++) {
    const h = t.hand;
    if (h && h.street !== 'complete' && h.street !== 'showdown') {
      if (h.toAct === null) break;
      if (now < h.deadline) break;
      const at = h.deadline;
      const s = t.seats[h.toAct];
      let act: { type: ActionType; amount?: number; auto?: boolean };
      if (s.isBot) act = decideBot(t, h.toAct);
      else {
        const L = legalActions(t, h.toAct);
        act = { type: L.canCheck ? 'check' : 'fold', auto: true };
        if (!s.sittingOut && !s.leaving) {
          s.timeouts += 1;
          if (s.timeouts >= 2) { s.sittingOut = true; s.sitOutAt = now; }
        }
      }
      try {
        applyAction(t, h.toAct, act, s.isBot ? at : now, events, rng);
      } catch {
        applyAction(t, h.toAct, { type: legalActions(t, h.toAct).canCheck ? 'check' : 'fold' }, now, events, rng);
      }
      changed = true;
      continue;
    }
    if (t.nextHandAt !== null && now >= t.nextHandAt) {
      const started = startHand(t, Math.max(now - 0, t.nextHandAt), events, rng);
      changed = true;
      if (!started) break;
      continue;
    }
    break;
  }
  return changed;
}

/** When the table next needs attention (for lazy ticking). */
export function dueAt(t: TableState): number | null {
  const h = t.hand;
  if (h && h.street !== 'complete' && h.street !== 'showdown' && h.toAct !== null) return h.deadline;
  return t.nextHandAt;
}

/** Remove a player; cashes out immediately if not in a live hand. */
export function standUp(t: TableState, index: number, now: number, events: EngineEvent[], rng: () => number = Math.random) {
  const s = t.seats[index];
  if (!s.playerId) return;
  const handRunning = !!t.hand && t.hand.street !== 'complete' && s.inHand;
  if (handRunning && s.folded) { s.leaving = true; return; } // chips already in the pot stay there
  if (handRunning) {
    s.leaving = true;
    if (t.hand!.toAct === index) applyAction(t, index, { type: 'fold' }, now, events, rng);
    else { s.folded = true; s.lastAction = 'Fold'; log(t, index, 'folds and leaves', now); maybeFinishRound(t, now, events, rng, t.hand!.toAct, true); }
    return;
  }
  if (!s.isBot && t.mode === 'cash' && s.stack > 0) events.push({ type: 'cashout', playerId: s.playerId, amount: s.stack, seat: index });
  clearSeat(t, index);
}
