import { headers } from 'next/headers';
import { q } from './db';
import { HttpError } from './http';

export function clientIp() {
  const h = headers();
  return (h.get('x-forwarded-for') || '').split(',')[0].trim() || h.get('x-real-ip') || 'unknown';
}

/** Allow `limit` attempts per `windowMin` minutes for a key. */
export async function rateLimit(key: string, limit: number, windowMin: number) {
  const r = await q(`select count(*)::int as n from login_attempts where key = $1 and at > now() - ($2 || ' minutes')::interval`, [key, windowMin]);
  if (r[0].n >= limit) throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
  await q(`insert into login_attempts (key) values ($1)`, [key]);
  if (Math.random() < 0.02) await q(`delete from login_attempts where at < now() - interval '1 day'`);
}

export async function audit(actorId: string | null, action: string, target: string | null, details: any = null) {
  await q(`insert into audit_log (actor_id, action, target, details) values ($1,$2,$3,$4)`, [actorId, action, target, details]);
}
