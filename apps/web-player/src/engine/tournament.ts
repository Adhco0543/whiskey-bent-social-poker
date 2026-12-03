import { emptySeat, TableState } from './game';

export interface Level { sb: number; bb: number; ante: number }

/** Standard blind structure scaled to a starting stack. */
export function blindStructure(startingStack: number, speed: 'turbo' | 'regular' = 'regular'): Level[] {
  const base = Math.max(10, Math.round(startingStack / 100 / 5) * 5); // ~100 big blinds deep at level 1... scaled below
  const mult = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500];
  const bb0 = Math.max(2, Math.round(base / (speed === 'turbo' ? 1 : 1.5)));
  const nice = (x: number) => {
    const steps = [1, 2, 2.5, 3, 4, 5, 6, 8, 10];
    const mag = 10 ** Math.floor(Math.log10(x));
    let best = mag;
    for (const s of steps) if (Math.abs(s * mag - x) < Math.abs(best - x)) best = s * mag;
    return Math.round(best);
  };
  const out: Level[] = [];
  for (const m of mult) {
    const bb = nice(bb0 * m);
    if (out.length && bb <= out[out.length - 1].bb) continue; // rounding can repeat a level; skip it
    const sb = Math.max(1, Math.round(bb / 2));
    const ante = out.length >= 4 ? Math.max(1, nice(bb / 8)) : 0;
    out.push({ sb, bb, ante });
  }
  return out;
}

/** Payout percentages by field size. Returns fractions summing to 1. */
export function payoutTable(entrants: number): number[] {
  if (entrants <= 3) return [1];
  if (entrants <= 6) return [0.65, 0.35];
  if (entrants <= 10) return [0.5, 0.3, 0.2];
  if (entrants <= 18) return [0.4, 0.25, 0.17, 0.11, 0.07];
  if (entrants <= 30) return [0.34, 0.22, 0.15, 0.1, 0.075, 0.06, 0.055];
  if (entrants <= 60) return [0.3, 0.19, 0.13, 0.095, 0.075, 0.06, 0.05, 0.04, 0.035, 0.025];
  const n = Math.max(10, Math.round(entrants * 0.15));
  const raw = Array.from({ length: n }, (_, i) => 1 / Math.pow(i + 1, 0.9));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((x) => x / sum);
}

export function payouts(prizePool: number, entrants: number, custom?: number[] | null): number[] {
  const pct = custom && custom.length ? custom : payoutTable(entrants);
  const amounts = pct.map((p) => Math.floor(prizePool * p));
  const diff = prizePool - amounts.reduce((a, b) => a + b, 0);
  if (amounts.length) amounts[0] += diff;
  return amounts.slice(0, entrants);
}

export const playersOn = (t: TableState) => t.seats.filter((s) => s.playerId).length;
export const betweenHands = (t: TableState) => !t.hand || t.hand.street === 'complete';

export interface Move { playerId: string; fromTable: string; toTable: string; toSeat: number }

/**
 * Balance tournament tables. Only tables that are between hands donate players.
 * Breaks a table when the field fits on fewer tables, otherwise evens counts
 * so no two tables differ by more than one player.
 */
export function balance(tables: TableState[], seatsPerTable: number, now: number, canDonate: (t: TableState) => boolean = betweenHands): { moves: Move[]; closed: string[] } {
  const moves: Move[] = [];
  const closed: string[] = [];
  const open = () => tables.filter((t) => !closed.includes(t.id));
  const move = (from: TableState, seatIdx: number, to: TableState) => {
    const empty = to.seats.find((s) => !s.playerId);
    if (!empty) return false;
    const s = from.seats[seatIdx];
    const target = to.seats[empty.index];
    Object.assign(target, emptySeat(empty.index), {
      playerId: s.playerId, name: s.name, isBot: s.isBot, stack: s.stack, sittingOut: s.sittingOut, joinedAt: now,
    });
    moves.push({ playerId: s.playerId!, fromTable: from.id, toTable: to.id, toSeat: empty.index });
    from.seats[seatIdx] = emptySeat(seatIdx);
    if (to.nextHandAt === null && betweenHands(to)) to.nextHandAt = now + 1500;
    return true;
  };

  for (let guard = 0; guard < 50; guard++) {
    const list = open();
    if (list.length <= 1) break;
    const total = list.reduce((a, t) => a + playersOn(t), 0);
    const needed = Math.max(1, Math.ceil(total / seatsPerTable));
    if (list.length > needed) {
      // break the smallest idle table
      const idle = list.filter(canDonate).sort((a, b) => playersOn(a) - playersOn(b));
      const victim = idle[0];
      if (!victim) break;
      const others = list.filter((t) => t.id !== victim.id);
      const capacity = others.reduce((a, t) => a + (seatsPerTable - playersOn(t)), 0);
      if (capacity < playersOn(victim)) break;
      for (const s of victim.seats.filter((x) => x.playerId)) {
        const dest = others.slice().sort((a, b) => playersOn(a) - playersOn(b))[0];
        move(victim, s.index, dest);
      }
      victim.hand = null;
      victim.nextHandAt = null;
      closed.push(victim.id);
      continue;
    }
    const sorted = list.slice().sort((a, b) => playersOn(b) - playersOn(a));
    const big = sorted.find(canDonate);
    const small = sorted[sorted.length - 1];
    if (!big || big.id === small.id || playersOn(big) - playersOn(small) < 2) break;
    // move the player who would post the big blind soonest (fairness approximation: next after button+1)
    const candidates = big.seats.filter((s) => s.playerId);
    const pick = candidates[(candidates.findIndex((s) => s.index > big.button) + 1) % candidates.length] ?? candidates[0];
    if (!move(big, pick.index, small)) break;
  }
  return { moves, closed };
}
