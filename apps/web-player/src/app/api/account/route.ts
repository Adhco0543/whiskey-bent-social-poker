import { requireUser, verifyPassword, hashPassword } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { body, handler, HttpError, ok } from '@/lib/http';
import { audit } from '@/lib/ratelimit';

const BREAKS: Record<string, number> = { '24h': 1, '7d': 7, '30d': 30, '180d': 180, '365d': 365 };

export const POST = handler(async (req: Request) => {
  const u = await requireUser();
  const b = await body(req);
  if (b.action === 'self_exclude') {
    const days = BREAKS[String(b.period)];
    if (!days) throw new HttpError(400, 'Choose a break length');
    const until = new Date(Date.now() + days * 86400000);
    await q(`update users set self_excluded_until = greatest(coalesce(self_excluded_until, now()), $2) where id = $1`, [u.id, until]);
    await audit(u.id, 'self_exclude', u.id, { days });
    return ok({ until });
  }
  if (b.action === 'password') {
    const row = await one(`select password_hash from users where id = $1`, [u.id]);
    if (!(await verifyPassword(String(b.current || ''), row.password_hash))) throw new HttpError(400, 'Current password is incorrect');
    if (String(b.next || '').length < 10) throw new HttpError(400, 'New password must be at least 10 characters');
    await q(`update users set password_hash = $2 where id = $1`, [u.id, await hashPassword(String(b.next))]);
    return ok({ ok: true });
  }
  throw new HttpError(400, 'Unknown action');
});
