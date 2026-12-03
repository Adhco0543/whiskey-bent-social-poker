/* Create tables and seed starter content. Safe to run more than once. */
import { readFileSync } from 'fs';
import { join } from 'path';
import { pool, q } from '../src/lib/db';
import { US_STATES, DEFAULT_SC_BLOCKED } from '../src/lib/states';
import { DEFAULT_SETTINGS } from '../src/lib/settings';
import { createCashTable } from '../src/lib/tables';

async function main() {
  const sql = readFileSync(join(__dirname, '..', 'sql', '001_schema.sql'), 'utf8');
  await pool().query(sql);
  for (const [code, name] of US_STATES) {
    await q(`insert into compliance_states (state, name, sc_allowed, note) values ($1,$2,$3,$4) on conflict (state) do nothing`,
      [code, name, !DEFAULT_SC_BLOCKED.includes(code), DEFAULT_SC_BLOCKED.includes(code) ? 'Sweeps play off by default (2026 state ban/block trackers). Verify with counsel.' : null]);
  }
  await q(`insert into settings (key, value) values ('main', $1) on conflict (key) do nothing`, [DEFAULT_SETTINGS]);
  const n = (await q(`select count(*)::int as n from poker_tables where kind = 'cash'`))[0].n;
  if (n === 0) {
    const tables = [
      { id: 'saloon-starter', name: 'The Hitching Post', variant: 'NLH', currency: 'GC', maxSeats: 6, sb: 5, bb: 10, minBuyIn: 400, maxBuyIn: 2000, bots: 4, description: 'Low stakes, friendly game. Good place to learn.' },
      { id: 'whiskey-room', name: 'The Whiskey Room', variant: 'NLH', currency: 'GC', maxSeats: 6, sb: 25, bb: 50, minBuyIn: 2000, maxBuyIn: 10000, bots: 4, description: 'The house game. Six-handed No-Limit Hold\u2019em.' },
      { id: 'high-noon', name: 'High Noon', variant: 'NLH', currency: 'GC', maxSeats: 9, sb: 100, bb: 200, minBuyIn: 8000, maxBuyIn: 40000, bots: 6, description: 'Full ring, big blinds, bigger stacks.' },
      { id: 'omaha-outpost', name: 'Omaha Outpost', variant: 'PLO', currency: 'GC', maxSeats: 6, sb: 25, bb: 50, minBuyIn: 2000, maxBuyIn: 10000, bots: 4, description: 'Pot-Limit Omaha. Four cards, use exactly two.' },
      { id: 'sweeps-saloon', name: 'Sweeps Saloon', variant: 'NLH', currency: 'SC', maxSeats: 6, sb: 1, bb: 2, minBuyIn: 80, maxBuyIn: 400, bots: 0, description: 'Promotional Sweeps Coins. People only, no computer players.' },
      { id: 'sweeps-omaha', name: 'Gold Dust Omaha', variant: 'PLO', currency: 'SC', maxSeats: 6, sb: 1, bb: 2, minBuyIn: 80, maxBuyIn: 400, bots: 0, description: 'Promotional Sweeps Coins Pot-Limit Omaha. People only.' },
    ] as const;
    let sort = 0;
    for (const t of tables) await createCashTable({ ...t, sort: sort++ } as any);
  }
  const m = (await q(`select count(*)::int as n from sng_templates`))[0].n;
  if (m === 0) {
    const tpls = [
      ['Dust Devil Turbo', 'NLH', 6, 500, 1500, 3, 30, 0],
      ['Hitching Post Six', 'NLH', 6, 2000, 1500, 4, 45, 1],
      ['Omaha Showdown', 'PLO', 6, 1000, 1500, 4, 45, 2],
      ['High Noon Duel', 'NLH', 2, 1000, 1500, 3, 20, 3],
    ];
    for (const t of tpls) await q(
      `insert into sng_templates (name, variant, seats, buy_in, starting_stack, level_minutes, bot_fill_seconds, sort) values ($1,$2,$3,$4,$5,$6,$7,$8)`, t);
  }
  console.log('Database ready');
  await pool().end();
}

main().catch((e) => { console.error(e); process.exit(1); });
