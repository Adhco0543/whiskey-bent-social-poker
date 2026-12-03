import { randomInt } from 'crypto';

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';

export type Card = string; // e.g. "As", "Td", "2c"

export const rankOf = (c: Card) => RANKS.indexOf(c[0]) + 2;
export const suitOf = (c: Card) => c[1];

export function newDeck(): Card[] {
  const deck: Card[] = [];
  for (const r of RANKS) for (const s of SUITS) deck.push(r + s);
  return deck;
}

/** Cryptographically secure Fisher-Yates shuffle (server side only). */
export function shuffle<T>(items: T[], rng: (n: number) => number = randomInt): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function isValidCard(c: string): boolean {
  return c.length === 2 && RANKS.includes(c[0]) && SUITS.includes(c[1]);
}
