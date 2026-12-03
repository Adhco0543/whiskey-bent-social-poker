import { newDeck } from './cards';
import { bestScore, Variant } from './evaluate';
import { ActionType, legalActions, TableState } from './game';

export const BOT_NAMES = [
  'Dusty Pete', 'Whiskey Jill', 'Rattlesnake Ray', 'Copper Kate', 'Tumbleweed Tom', 'Six-Gun Sal',
  'Bourbon Betty', 'Ol\u2019 Hank', 'Lucky Lou', 'Cactus Carl', 'Prairie Rose', 'Mesa Mike',
  'Sagebrush Sue', 'Buckshot Bill', 'Dakota Dee', 'Rawhide Rick', 'Silver Belle', 'Gulch Gus',
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}

/** Monte Carlo equity of hole cards vs `opponents` random hands. */
export function equity(variant: Variant, hole: string[], board: string[], opponents: number, sims: number, rng: () => number = Math.random): number {
  const used = new Set([...hole, ...board]);
  const stub = newDeck().filter((c) => !used.has(c));
  const holeN = variant === 'PLO' ? 4 : 2;
  let won = 0;
  for (let n = 0; n < sims; n++) {
    const d = stub.slice();
    const draw = () => { const j = Math.floor(rng() * d.length); const c = d[j]; d[j] = d[d.length - 1]; d.pop(); return c; };
    const full = board.slice();
    while (full.length < 5) full.push(draw());
    const mine = bestScore(variant, hole, full);
    let best = 0; let ties = 0; let lost = false;
    for (let o = 0; o < opponents; o++) {
      const oh: string[] = [];
      for (let k = 0; k < holeN; k++) oh.push(draw());
      const s = bestScore(variant, oh, full);
      if (s > mine) { lost = true; break; }
      if (s === mine) ties++;
      if (s > best) best = s;
    }
    if (!lost) won += ties ? 1 / (ties + 1) : 1;
  }
  return won / sims;
}

export function decideBot(t: TableState, i: number, rng: () => number = Math.random): { type: ActionType; amount?: number } {
  const h = t.hand!;
  const me = t.seats[i];
  const L = legalActions(t, i);
  const opponents = t.seats.filter((s) => s.index !== i && s.inHand && !s.folded).length;
  const style = hash(me.name); // 0 = tight/passive, 1 = loose/aggressive
  const aggression = 0.35 + style * 0.5;
  const sims = t.variant === 'PLO' ? 90 : 160;
  const eq = equity(t.variant, me.cards, h.board, Math.max(1, opponents), sims, rng);
  const fair = 1 / (opponents + 1);
  const potOdds = L.toCall > 0 ? L.toCall / (L.pot + L.toCall) : 0;
  const strength = eq / fair; // >1 means better than average
  const r = rng();

  const sizeTo = (fraction: number) => {
    const target = h.currentBet + Math.round((L.pot + L.toCall) * fraction) + L.toCall;
    const preflopTarget = h.street === 'preflop' ? Math.round(h.currentBet * (2.5 + r)) + L.toCall : target;
    const want = h.street === 'preflop' ? Math.max(preflopTarget, L.minRaiseTo) : Math.max(target, L.minRaiseTo);
    const to = Math.min(L.maxRaiseTo, Math.max(L.minRaiseTo, Math.round(want / Math.max(1, t.bigBlind / 2)) * Math.max(1, t.bigBlind / 2)));
    return to;
  };

  if (L.canCheck) {
    if (L.canRaise && (strength > 1.45 - aggression * 0.3 || (r < 0.06 + aggression * 0.08 && h.street !== 'preflop'))) {
      return { type: 'raise', amount: sizeTo(0.5 + r * 0.35) };
    }
    return { type: 'check' };
  }
  // Facing a bet
  if (L.canRaise && strength > 1.75 - aggression * 0.25 && eq > 0.42) {
    if (eq > 0.8 && r < 0.3) return { type: 'raise', amount: L.maxRaiseTo };
    return { type: 'raise', amount: sizeTo(0.6 + r * 0.4) };
  }
  const callable = eq + aggression * 0.06 >= potOdds * 1.05;
  const cheap = L.toCall <= t.bigBlind && h.street === 'preflop' && strength > 0.75;
  if (callable || cheap) return { type: 'call' };
  if (r < 0.03 * aggression && L.toCall < me.stack * 0.1) return { type: 'call' };
  return { type: 'fold' };
}
