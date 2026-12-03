import { body, handler, HttpError, ok } from '@/lib/http';
import { tx } from '@/lib/db';
import { createSession, hashPassword } from '@/lib/auth';
import { adjust } from '@/lib/wallet';
import { ageOn, getSettings, scEligible, stateRule } from '@/lib/settings';
import { audit, clientIp, rateLimit } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req: Request) => {
  const b = await body(req);
  const email = String(b.email || '').trim().toLowerCase();
  const username = String(b.username || '').trim();
  const password = String(b.password || '');
  const state = String(b.state || '').toUpperCase();
  const birth = new Date(String(b.birthDate || ''));
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new HttpError(400, 'Username must be 3–20 letters, numbers or underscores');
  if (password.length < 10) throw new HttpError(400, 'Password must be at least 10 characters');
  if (!b.agree) throw new HttpError(400, 'Please accept the house rules and terms');
  await rateLimit(`signup:${clientIp()}`, 8, 60);
  const rule = await stateRule(state);
  if (!rule) throw new HttpError(400, 'Choose your state');
  if (!rule.allowed) throw new HttpError(403, `Whiskey Bent is not available in ${rule.name}`);
  if (isNaN(birth.getTime()) || ageOn(birth) < rule.min_age) throw new HttpError(403, `You must be ${rule.min_age} or older to play`);
  const s = await getSettings();
  const sc = await scEligible({ state });
  const admins = (process.env.ADMIN_EMAILS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const hash = await hashPassword(password);
  const user = await tx(async (c) => {
    const u = (await c.query(
      `insert into users (email, username, password_hash, state, birth_date, role, last_login_at) values ($1,$2,$3,$4,$5,$6, now()) returning id, username`,
      [email, username, hash, state, birth.toISOString().slice(0, 10), admins.includes(email) ? 'admin' : 'player'])).rows[0];
    await adjust(c, u.id, 'GC', s.signupBonus.gc, 'signup_bonus');
    if (sc && s.signupBonus.sc > 0) await adjust(c, u.id, 'SC', s.signupBonus.sc, 'signup_bonus');
    return u;
  });
  await audit(user.id, 'signup', user.id, { state });
  await createSession(user.id);
  return ok({ ok: true, bonus: { gc: s.signupBonus.gc, sc: sc ? s.signupBonus.sc : 0 } });
});
