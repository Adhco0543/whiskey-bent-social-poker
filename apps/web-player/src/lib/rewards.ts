import { q, tx } from './db';
import { HttpError } from './http';
import { adjust } from './wallet';
import { getSettings, scEligible } from './settings';

export const CYCLE_DAYS = 30;
const DAY_MS = 86400000;

/** 0.10 SC on day 1, +0.05 per day within a week and +0.05 per new week; day 30 pays 5.00 SC. */
export function scForDay(day: number): number {
  if (day === CYCLE_DAYS) return 5;
  const z = day - 1;
  return (10 + (z % 7) * 5 + Math.floor(z / 7) * 5) / 100;
}

const utcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function streak(userId: string, today: Date, c?: any) {
  const sql = `select login_date from daily_logins where user_id = $1 and login_date < $2 order by login_date desc limit ${CYCLE_DAYS}`;
  const rows = c ? (await c.query(sql, [userId, iso(today)])).rows : await q(sql, [userId, iso(today)]);
  let n = 0;
  for (const r of rows) {
    const d = utcDay(new Date(r.login_date));
    if (d.getTime() !== today.getTime() - (n + 1) * DAY_MS) break;
    n++;
  }
  return n;
}

export async function rewardStatus(user: { id: string; state: string }) {
  const today = utcDay(new Date());
  const s = await getSettings();
  const claimed = (await q(`select day, amount from daily_logins where user_id = $1 and login_date = $2`, [user.id, iso(today)]))[0];
  const n = await streak(user.id, today);
  const day = claimed ? claimed.day : (n % CYCLE_DAYS) + 1;
  const next = claimed ? (day === CYCLE_DAYS ? 1 : day + 1) : day;
  const sc = await scEligible(user);
  return {
    canClaim: !claimed, day, cycleDays: CYCLE_DAYS, timezone: 'UTC',
    todayReward: { sc: sc ? scForDay(day) : 0, gc: s.dailyGc.base + s.dailyGc.perDay * (day - 1) },
    nextReward: { sc: sc ? scForDay(next) : 0, gc: s.dailyGc.base + s.dailyGc.perDay * (next - 1) },
    scEligible: sc,
    schedule: Array.from({ length: CYCLE_DAYS }, (_, i) => ({ day: i + 1, sc: sc ? scForDay(i + 1) : 0, gc: s.dailyGc.base + s.dailyGc.perDay * i })),
    nextResetAt: today.getTime() + DAY_MS,
  };
}

export async function claimDaily(user: { id: string; state: string }) {
  const today = utcDay(new Date());
  const s = await getSettings();
  const sc = await scEligible(user);
  return tx(async (c) => {
    await c.query(`select id from users where id = $1 for update`, [user.id]);
    const n = await streak(user.id, today, c);
    const day = (n % CYCLE_DAYS) + 1;
    const scAmt = sc ? scForDay(day) : 0;
    const gcAmt = s.dailyGc.base + s.dailyGc.perDay * (day - 1);
    const ins = await c.query(
      `insert into daily_logins (user_id, login_date, day, amount) values ($1,$2,$3,$4) on conflict do nothing returning day`,
      [user.id, iso(today), day, scAmt]);
    if (ins.rowCount !== 1) throw new HttpError(409, 'You already claimed today. Come back after midnight UTC.');
    await adjust(c, user.id, 'GC', gcAmt, 'daily_reward', iso(today), `Day ${day}`);
    if (scAmt > 0) await adjust(c, user.id, 'SC', scAmt, day === CYCLE_DAYS ? 'monthly_reward' : 'daily_reward', iso(today), `Day ${day}`);
    return { day, gc: gcAmt, sc: scAmt };
  });
}

/** Free Gold Coin top-up when a player runs low. */
export async function refill(userId: string) {
  const s = await getSettings();
  return tx(async (c) => {
    const u = (await c.query(`select gc_balance, last_refill_at from users where id = $1 for update`, [userId])).rows[0];
    if (Number(u.gc_balance) >= s.refill.threshold) throw new HttpError(400, `Free refills are available when you have under ${s.refill.threshold.toLocaleString()} GC`);
    if (u.last_refill_at && Date.now() - new Date(u.last_refill_at).getTime() < s.refill.hours * 3600000) {
      const at = new Date(new Date(u.last_refill_at).getTime() + s.refill.hours * 3600000);
      throw new HttpError(429, `Your next free refill is available at ${at.toUTCString()}`);
    }
    const amt = s.refill.amount - Number(u.gc_balance);
    await adjust(c, userId, 'GC', amt, 'free_refill');
    await c.query(`update users set last_refill_at = now() where id = $1`, [userId]);
    return { amount: amt };
  });
}
