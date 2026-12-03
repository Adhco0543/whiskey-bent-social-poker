import test from 'node:test';
import assert from 'node:assert/strict';
import { createTable, seatPlayer } from '../src/engine/game';
import { balance, blindStructure, payouts } from '../src/engine/tournament';

const table = (id: string, n: number) => {
  const t = createTable({ id, name: id, variant: 'NLH', mode: 'mtt', currency: 'T', maxSeats: 6, smallBlind: 10, bigBlind: 20 } as any);
  for (let i = 0; i < n; i++) seatPlayer(t, i, { playerId: `${id}-p${i}`, name: `${id}${i}`, isBot: true, stack: 1000 }, 0);
  return t;
};
const count = (t: any) => t.seats.filter((s: any) => s.playerId).length;

test('uneven tables are balanced to within one player', () => {
  const a = table('a', 6), b = table('b', 3);
  const r = balance([a, b], 6, 0);
  assert.ok(Math.abs(count(a) - count(b)) <= 1);
  assert.equal(count(a) + count(b), 9);
  assert.equal(r.closed.length, 0);
});

test('tables merge when players fit on fewer tables, chips preserved', () => {
  const a = table('a', 3), b = table('b', 2), c = table('c', 4);
  const r = balance([a, b, c], 6, 0);
  assert.equal(r.closed.length, 1);
  const open = [a, b, c].filter((t) => !r.closed.includes(t.id));
  assert.equal(open.reduce((x, t) => x + count(t), 0), 9);
  const chips = open.flatMap((t) => t.seats).reduce((x, s) => x + s.stack, 0);
  assert.equal(chips, 9000);
});

test('blind levels always increase and payouts sum to the pool', () => {
  for (const stack of [1500, 3000, 5000, 10000]) {
    const L = blindStructure(stack);
    for (let i = 1; i < L.length; i++) assert.ok(L[i].bb > L[i - 1].bb, `stack ${stack} level ${i}`);
  }
  for (const n of [2, 6, 9, 18, 45, 120]) assert.equal(payouts(12345, n).reduce((a, b) => a + b, 0), 12345);
});
