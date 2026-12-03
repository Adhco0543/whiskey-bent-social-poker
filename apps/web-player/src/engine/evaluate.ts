import { Card, rankOf, suitOf } from './cards';

export type Variant = 'NLH' | 'PLO';

export const CATEGORY_NAMES = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
  'Royal Flush',
];

const RANK_NAMES: Record<number, [string, string]> = {
  2: ['Two', 'Twos'], 3: ['Three', 'Threes'], 4: ['Four', 'Fours'], 5: ['Five', 'Fives'],
  6: ['Six', 'Sixes'], 7: ['Seven', 'Sevens'], 8: ['Eight', 'Eights'], 9: ['Nine', 'Nines'],
  10: ['Ten', 'Tens'], 11: ['Jack', 'Jacks'], 12: ['Queen', 'Queens'], 13: ['King', 'Kings'], 14: ['Ace', 'Aces'],
};

const BASE = 15;
const CAT_DIV = BASE ** 5;

/** Score a five-card hand. Higher is better; equal scores tie. */
export function eval5(cards: Card[]): number {
  const r = cards.map(rankOf).sort((a, b) => b - a);
  const s0 = suitOf(cards[0]);
  let flush = true;
  for (let i = 1; i < 5; i++) if (suitOf(cards[i]) !== s0) { flush = false; break; }
  const counts: Record<number, number> = {};
  for (const x of r) counts[x] = (counts[x] || 0) + 1;
  const groups = Object.keys(counts)
    .map((k) => [Number(k), counts[Number(k)]] as [number, number])
    .sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let straightHigh = 0;
  if (groups.length === 5) {
    if (r[0] - r[4] === 4) straightHigh = r[0];
    else if (r[0] === 14 && r[1] === 5) straightHigh = 5; // wheel
  }
  let cat: number;
  let kick: number[];
  if (straightHigh && flush) { cat = straightHigh === 14 ? 9 : 8; kick = [straightHigh]; }
  else if (groups[0][1] === 4) { cat = 7; kick = [groups[0][0], groups[1][0]]; }
  else if (groups[0][1] === 3 && groups[1][1] === 2) { cat = 6; kick = [groups[0][0], groups[1][0]]; }
  else if (flush) { cat = 5; kick = r; }
  else if (straightHigh) { cat = 4; kick = [straightHigh]; }
  else if (groups[0][1] === 3) { cat = 3; kick = groups.map((g) => g[0]); }
  else if (groups[0][1] === 2 && groups[1][1] === 2) { cat = 2; kick = groups.map((g) => g[0]); }
  else if (groups[0][1] === 2) { cat = 1; kick = groups.map((g) => g[0]); }
  else { cat = 0; kick = r; }
  let score = cat;
  for (let i = 0; i < 5; i++) score = score * BASE + (kick[i] || 0);
  return score;
}

export const categoryOf = (score: number) => Math.floor(score / CAT_DIV);

function combos<T>(arr: T[], k: number): T[][] {
  const out: T[][] = [];
  const pick: T[] = [];
  const go = (start: number) => {
    if (pick.length === k) { out.push(pick.slice()); return; }
    for (let i = start; i <= arr.length - (k - pick.length); i++) {
      pick.push(arr[i]);
      go(i + 1);
      pick.pop();
    }
  };
  go(0);
  return out;
}

const comboCache = new Map<string, number[][]>();
function indexCombos(n: number, k: number): number[][] {
  const key = n + ':' + k;
  let c = comboCache.get(key);
  if (!c) { c = combos([...Array(n).keys()], k); comboCache.set(key, c); }
  return c;
}

export interface BestHand { score: number; category: number; name: string; cards: Card[] }

/**
 * Best five-card hand.
 * Hold'em: any five of hole + board.
 * Omaha: exactly two hole cards plus exactly three board cards.
 */
export function bestHand(variant: Variant, hole: Card[], board: Card[]): BestHand {
  let best = -1;
  let bestCards: Card[] = [];
  if (variant === 'PLO') {
    for (const h of indexCombos(hole.length, 2)) {
      for (const b of indexCombos(board.length, 3)) {
        const five = [hole[h[0]], hole[h[1]], board[b[0]], board[b[1]], board[b[2]]];
        const s = eval5(five);
        if (s > best) { best = s; bestCards = five; }
      }
    }
  } else {
    const all = hole.concat(board);
    for (const c of indexCombos(all.length, 5)) {
      const five = c.map((i) => all[i]);
      const s = eval5(five);
      if (s > best) { best = s; bestCards = five; }
    }
  }
  return { score: best, category: categoryOf(best), name: describe(best), cards: bestCards };
}

/** Fast score-only version for simulations. */
export function bestScore(variant: Variant, hole: Card[], board: Card[]): number {
  let best = -1;
  if (variant === 'PLO') {
    for (const h of indexCombos(hole.length, 2)) for (const b of indexCombos(board.length, 3)) {
      const s = eval5([hole[h[0]], hole[h[1]], board[b[0]], board[b[1]], board[b[2]]]);
      if (s > best) best = s;
    }
  } else {
    const all = hole.concat(board);
    for (const c of indexCombos(all.length, 5)) {
      const s = eval5([all[c[0]], all[c[1]], all[c[2]], all[c[3]], all[c[4]]]);
      if (s > best) best = s;
    }
  }
  return best;
}

export function describe(score: number): string {
  const cat = categoryOf(score);
  const k: number[] = [];
  let rest = score % CAT_DIV;
  for (let i = 0; i < 5; i++) { k.unshift(rest % BASE); rest = Math.floor(rest / BASE); }
  const one = (r: number) => RANK_NAMES[r]?.[0] ?? '';
  const many = (r: number) => RANK_NAMES[r]?.[1] ?? '';
  switch (cat) {
    case 9: return 'Royal Flush';
    case 8: return `Straight Flush, ${one(k[0])} high`;
    case 7: return `Four of a Kind, ${many(k[0])}`;
    case 6: return `Full House, ${many(k[0])} full of ${many(k[1])}`;
    case 5: return `Flush, ${one(k[0])} high`;
    case 4: return `Straight, ${one(k[0])} high`;
    case 3: return `Three of a Kind, ${many(k[0])}`;
    case 2: return `Two Pair, ${many(k[0])} and ${many(k[1])}`;
    case 1: return `Pair of ${many(k[0])}`;
    default: return `${one(k[0])} high`;
  }
}
