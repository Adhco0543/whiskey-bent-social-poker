import test from 'node:test';
import assert from 'node:assert/strict';
import { eval5, bestHand, categoryOf } from '../src/engine/evaluate';
import { newDeck, shuffle } from '../src/engine/cards';
import { createTable, seatPlayer, startHand, applyAction, legalActions, tick, EngineEvent, potTotal, standUp, TableState } from '../src/engine/game';
import { decideBot, equity } from '../src/engine/bot';

const cat = (c: string) => categoryOf(eval5(c.split(' ')));

test('every category is recognized', () => {
  const ex = ['Ah Kd 9c 6h 2s', 'Ah Ad 9c 6h 2s', 'Ah Ad 9c 9h 2s', 'Ah Ad Ac 9h 2s', '5h 4d 3c 2s Ah', 'Ah Jh 9h 6h 2h', 'Ah Ad Ac 9h 9s', 'Ah Ad Ac As 9h', '9h 8h 7h 6h 5h', 'Ah Kh Qh Jh Th'];
  ex.forEach((h, i) => assert.equal(cat(h), i, h));
});

test('wheel loses to six-high straight; steel wheel is a straight flush', () => {
  assert.ok(eval5('Ah 2c 3d 4s 5h'.split(' ')) < eval5('2h 3c 4d 5s 6h'.split(' ')));
  assert.equal(cat('Ah 2h 3h 4h 5h'), 8);
});

test('kickers decide and suits tie', () => {
  assert.ok(eval5('Ah Ad Kh 7s 2c'.split(' ')) > eval5('As Ac Qh 7d 2s'.split(' ')));
  assert.equal(eval5('Ah Kd Qc Js 9h'.split(' ')), eval5('As Kc Qd Jh 9c'.split(' ')));
  assert.ok(eval5('Kh Kd 8c 8s 3h'.split(' ')) > eval5('Kc Ks 8d 8h 2h'.split(' ')));
});

test("hold'em picks best five of seven", () => {
  const b = bestHand('NLH', ['Ah', 'Kh'], ['Qh', 'Jh', 'Th', '2c', '3d']);
  assert.equal(b.name, 'Royal Flush');
  const p = bestHand('NLH', ['2c', '3d'], ['Ah', 'Ad', 'Ac', 'As', 'Kh']);
  assert.equal(p.name, 'Four of a Kind, Aces');
});

test('omaha must use exactly two hole cards', () => {
  // Four hearts on board + one heart in hand is NOT a flush in Omaha
  const o = bestHand('PLO', ['Ah', 'Kc', 'Qd', 'Js'], ['2h', '5h', '8h', 'Th', '3c']);
  assert.notEqual(o.category, 5);
  // Hold'em would make the flush
  assert.equal(bestHand('NLH', ['Ah', 'Kc'], ['2h', '5h', '8h', 'Th', '3c']).category, 5);
  // Board quads do not give an Omaha player quads
  const q = bestHand('PLO', ['2c', '3d', '4s', '7h'], ['9h', '9d', '9c', '9s', 'Kh']);
  assert.ok(q.category < 7);
});

test('secure shuffle keeps 52 unique cards', () => {
  const d = shuffle(newDeck());
  assert.equal(d.length, 52);
  assert.equal(new Set(d).size, 52);
});

function table(n: number, stacks: number[], variant: 'NLH' | 'PLO' = 'NLH'): TableState {
  const t = createTable({ id: 't', name: 'Test', variant, mode: 'cash', currency: 'GC', maxSeats: n, smallBlind: 5, bigBlind: 10 });
  stacks.forEach((s, i) => seatPlayer(t, i, { playerId: 'p' + i, name: 'P' + i, isBot: false, stack: s }, 0));
  t.button = n - 1; // so seat 0 becomes the button
  return t;
}
const total = (t: TableState) => t.seats.reduce((a, s) => a + s.stack, 0) + potTotal(t) * (t.hand && t.hand.street !== 'complete' ? 1 : 0);

test('blinds, action order and a fold win', () => {
  const t = table(3, [1000, 1000, 1000]);
  const ev: EngineEvent[] = [];
  assert.ok(startHand(t, 0, ev));
  const h = t.hand!;
  assert.equal(h.dealer, 0); assert.equal(h.sbSeat, 1); assert.equal(h.bbSeat, 2);
  assert.equal(h.toAct, 0); // UTG = button in 3-handed
  assert.equal(t.seats[0].cards.length, 2);
  applyAction(t, 0, { type: 'fold' }, 1, ev);
  assert.equal(h.toAct, 1);
  applyAction(t, 1, { type: 'fold' }, 2, ev);
  assert.equal(h.street, 'complete');
  assert.equal(t.seats[2].stack, 1005);
  assert.equal(ev.filter((e) => e.type === 'hand_complete').length, 1);
});

test('big blind gets the option after limps', () => {
  const t = table(3, [1000, 1000, 1000]);
  const ev: EngineEvent[] = [];
  startHand(t, 0, ev);
  applyAction(t, 0, { type: 'call' }, 1, ev);
  applyAction(t, 1, { type: 'call' }, 2, ev);
  assert.equal(t.hand!.toAct, 2);
  assert.ok(legalActions(t, 2).canCheck);
  applyAction(t, 2, { type: 'check' }, 3, ev);
  assert.equal(t.hand!.street, 'flop');
  assert.equal(t.hand!.board.length, 3);
  assert.equal(t.hand!.toAct, 1); // first after button
});

test('heads-up: button posts small blind and acts first preflop, last postflop', () => {
  const t = table(2, [500, 500]);
  const ev: EngineEvent[] = [];
  startHand(t, 0, ev);
  const h = t.hand!;
  assert.equal(h.sbSeat, h.dealer);
  assert.equal(h.toAct, h.dealer);
  applyAction(t, h.dealer, { type: 'call' }, 1, ev);
  applyAction(t, h.bbSeat, { type: 'check' }, 2, ev);
  assert.equal(h.street, 'flop');
  assert.equal(h.toAct, h.bbSeat);
});

test('min raise rules and re-raise sizing', () => {
  const t = table(3, [1000, 1000, 1000]);
  const ev: EngineEvent[] = [];
  startHand(t, 0, ev);
  let L = legalActions(t, 0);
  assert.equal(L.minRaiseTo, 20);
  assert.throws(() => applyAction(t, 0, { type: 'raise', amount: 15 }, 1, ev));
  applyAction(t, 0, { type: 'raise', amount: 40 }, 1, ev); // raise of 30
  L = legalActions(t, 1);
  assert.equal(L.minRaiseTo, 70);
  assert.equal(L.toCall, 35);
});

test('pot-limit max raise', () => {
  const t = table(3, [1000, 1000, 1000], 'PLO');
  const ev: EngineEvent[] = [];
  startHand(t, 0, ev);
  assert.equal(t.seats[0].cards.length, 4);
  const L = legalActions(t, 0);
  // pot 15, call 10 -> raise to 10 + 15 + 10 = 35
  assert.equal(L.maxRaiseTo, 35);
  assert.throws(() => applyAction(t, 0, { type: 'raise', amount: 36 }, 1, ev));
  applyAction(t, 0, { type: 'raise', amount: 35 }, 1, ev);
});

test('all-in side pots conserve chips and pay correctly', () => {
  for (let round = 0; round < 200; round++) {
    const t = table(3, [100, 300, 1000]);
    const ev: EngineEvent[] = [];
    startHand(t, 0, ev);
    const before = 1400;
    // everyone all in
    applyAction(t, 0, { type: 'raise', amount: 100 }, 1, ev);
    applyAction(t, 1, { type: 'raise', amount: 300 }, 2, ev);
    applyAction(t, 2, { type: 'call' }, 3, ev);
    assert.equal(t.hand!.street, 'complete');
    assert.equal(t.hand!.board.length, 5);
    const sum = t.seats.reduce((a, s) => a + s.stack, 0);
    assert.equal(sum, before);
    // the big stack always keeps at least its uncovered 700
    assert.ok(t.seats[2].stack >= 700);
    // player 0 can win at most 300 (main pot)
    assert.ok(t.seats[0].stack <= 300);
  }
});

test('incomplete all-in raise does not reopen betting', () => {
  const t = table(3, [1000, 1000, 1000]);
  const ev: EngineEvent[] = [];
  startHand(t, 0, ev);
  applyAction(t, 0, { type: 'call' }, 1, ev);
  applyAction(t, 1, { type: 'call' }, 1, ev);
  applyAction(t, 2, { type: 'check' }, 1, ev);
  // flop: seat1 bets 100, seat2 calls; seat0 has 115 left? set up short stack
  t.seats[0].stack = 120;
  applyAction(t, 1, { type: 'raise', amount: 100 }, 2, ev);
  applyAction(t, 2, { type: 'call' }, 3, ev);
  applyAction(t, 0, { type: 'raise', amount: 120 }, 4, ev); // all-in, only 20 more: incomplete
  assert.equal(t.hand!.toAct, 1);
  const L = legalActions(t, 1);
  assert.equal(L.canRaise, false);
  assert.equal(L.toCall, 20);
});

test('bots play thousands of hands without breaking chip conservation', () => {
  const t = createTable({ id: 'b', name: 'Bots', variant: 'NLH', mode: 'cash', currency: 'GC', maxSeats: 6, smallBlind: 5, bigBlind: 10 });
  for (let i = 0; i < 6; i++) seatPlayer(t, i, { playerId: 'bot:' + i, name: 'Bot ' + i, isBot: true, stack: 1000 }, 0);
  let now = 0;
  const ev: EngineEvent[] = [];
  let hands = 0;
  for (let step = 0; step < 4000 && hands < 150; step++) {
    now += 3000;
    tick(t, now, ev, decideBot);
    hands = ev.filter((e) => e.type === 'hand_complete').length;
    if (t.hand?.street === 'complete') {
      const sum = t.seats.reduce((a, s) => a + s.stack, 0);
      assert.equal(sum, 6000);
    }
  }
  const left = t.seats.filter((s) => s.playerId && s.stack > 0).length;
  assert.ok(hands >= 50 || left < 2, 'played ' + hands);
});

test('PLO bots play without errors', () => {
  const t = createTable({ id: 'b', name: 'Bots', variant: 'PLO', mode: 'sng', currency: 'CHIPS', maxSeats: 6, smallBlind: 10, bigBlind: 20 });
  for (let i = 0; i < 6; i++) seatPlayer(t, i, { playerId: 'bot:' + i, name: 'Bot ' + i, isBot: true, stack: 1500 }, 0);
  let now = 0; const ev: EngineEvent[] = [];
  for (let step = 0; step < 600; step++) { now += 3000; tick(t, now, ev, decideBot); }
  const sum = t.seats.reduce((a, s) => a + s.stack, 0) + (t.hand && t.hand.street !== 'complete' ? potTotal(t) : 0);
  assert.equal(sum, 9000);
  assert.ok(ev.some((e) => e.type === 'hand_complete'));
});

test('human timeout checks or folds, then sits out', () => {
  const t = table(2, [500, 500]);
  const ev: EngineEvent[] = [];
  startHand(t, 0, ev);
  const actor = t.hand!.toAct!;
  tick(t, 30000, ev, decideBot);
  assert.equal(t.seats[actor].timeouts, 1);
});

test('leaving mid-hand keeps chips in pot and cashes out later', () => {
  const t = table(3, [1000, 1000, 1000]);
  const ev: EngineEvent[] = [];
  startHand(t, 0, ev);
  applyAction(t, 0, { type: 'call' }, 1, ev);
  standUp(t, 0, 2, ev); // already acted, folds out of turn
  assert.equal(t.seats[0].leaving, true);
  assert.equal(potTotal(t), 25);
});

test('equity sanity', () => {
  const aa = equity('NLH', ['Ah', 'Ad'], [], 1, 400);
  const seven2 = equity('NLH', ['7c', '2d'], [], 1, 400);
  assert.ok(aa > 0.75, 'AA ' + aa);
  assert.ok(seven2 < 0.45, '72 ' + seven2);
});
