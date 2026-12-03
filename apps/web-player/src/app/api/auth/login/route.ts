import { body, handler, HttpError, ok } from '@/lib/http';
import { one, q } from '@/lib/db';
import { createSession, verifyPassword } from '@/lib/auth';
import { clientIp, rateLimit } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req: Request) => {
  const b = await body(req);
  const id = String(b.email || '').trim().toLowerCase();
  await rateLimit(`login:${id}`, 8, 15);
  await rateLimit(`loginip:${clientIp()}`, 30, 15);
  const u = await one(`select id, password_hash, banned from users where email = $1 or lower(username) = $1`, [id]);
  if (!u || !(await verifyPassword(String(b.password || ''), u.password_hash))) throw new HttpError(401, 'Email or password is incorrect');
  if (u.banned) throw new HttpError(403, 'This account has been closed. Contact support.');
  await q(`update users set last_login_at = now() where id = $1`, [u.id]);
  await createSession(u.id);
  return ok({ ok: true });
});
