import { one, q, Tx } from './db';

export interface Settings {
  signupBonus: { gc: number; sc: number };
  refill: { threshold: number; amount: number; hours: number };
  dailyGc: { base: number; perDay: number };
  scEnabled: boolean;
  redemptionsEnabled: false;
  mttSchedule: { name: string; variant: 'NLH' | 'PLO'; buyIn: number; startingStack: number; everyHours: number; botFill: number; maxPlayers: number; levelMinutes: number; guarantee: number; lateRegLevels: number }[];
}

export const DEFAULT_SETTINGS: Settings = {
  signupBonus: { gc: 10000, sc: 5 },
  refill: { threshold: 1000, amount: 5000, hours: 4 },
  dailyGc: { base: 500, perDay: 100 },
  scEnabled: true,
  redemptionsEnabled: false,
  mttSchedule: [
    { name: 'Hourly Roundup', variant: 'NLH', buyIn: 1000, startingStack: 3000, everyHours: 1, botFill: 12, maxPlayers: 60, levelMinutes: 4, guarantee: 25000, lateRegLevels: 3 },
    { name: 'Omaha Stampede', variant: 'PLO', buyIn: 2000, startingStack: 3000, everyHours: 3, botFill: 12, maxPlayers: 60, levelMinutes: 5, guarantee: 50000, lateRegLevels: 3 },
    { name: 'Midnight Gold Rush', variant: 'NLH', buyIn: 5000, startingStack: 5000, everyHours: 24, botFill: 18, maxPlayers: 120, levelMinutes: 6, guarantee: 250000, lateRegLevels: 4 },
  ],
};

export async function getSettings(c?: Tx): Promise<Settings> {
  const row = c
    ? (await c.query(`select value from settings where key = 'main'`)).rows[0]
    : await one(`select value from settings where key = 'main'`);
  return { ...DEFAULT_SETTINGS, ...(row?.value ?? {}), redemptionsEnabled: false };
}

export async function saveSettings(s: Partial<Settings>) {
  const cur = await getSettings();
  const next = { ...cur, ...s, redemptionsEnabled: false };
  await q(`insert into settings (key, value) values ('main', $1) on conflict (key) do update set value = excluded.value`, [next]);
  return next;
}

export async function stateRule(state: string) {
  return one<{ state: string; name: string; allowed: boolean; sc_allowed: boolean; min_age: number }>(
    `select * from compliance_states where state = $1`, [state],
  );
}

export function ageOn(birth: Date, now = new Date()) {
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const m = now.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birth.getUTCDate())) age--;
  return age;
}

export async function scEligible(user: { state: string }) {
  const s = await getSettings();
  if (!s.scEnabled) return false;
  const r = await stateRule(user.state);
  return !!r && r.allowed && r.sc_allowed;
}
