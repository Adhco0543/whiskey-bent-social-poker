import { scrypt, randomBytes, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { one } from './db';
import { HttpError } from './http';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: any) => Promise<Buffer>;
const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const COOKIE = 'wb_session';

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, 64, PARAMS);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string) {
  const [alg, s, k] = stored.split('$');
  if (alg !== 'scrypt' || !s || !k) return false;
  const key = await scryptAsync(pw, Buffer.from(s, 'base64'), 64, PARAMS);
  const expected = Buffer.from(k, 'base64');
  return expected.length === key.length && timingSafeEqual(expected, key);
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  return new TextEncoder().encode(s);
}

export async function createSession(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(secret());
  cookies().set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearSession() {
  cookies().set(COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
}

export interface SessionUser {
  id: string; email: string; username: string; role: 'player' | 'admin'; state: string;
  gc_balance: string; sc_balance: string; banned: boolean; self_excluded_until: string | null; birth_date: string;
  created_at: string;
}

export async function currentUser(): Promise<SessionUser | null> {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const u = await one<SessionUser>(
      `select id, email, username, role, state, gc_balance, sc_balance, banned, self_excluded_until, birth_date, created_at from users where id = $1`,
      [payload.sub],
    );
    if (!u || u.banned) return null;
    return u;
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) throw new HttpError(401, 'Please sign in');
  return u;
}

export async function requirePlayer(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.self_excluded_until && new Date(u.self_excluded_until) > new Date()) {
    throw new HttpError(403, `Your account is in a self-exclusion break until ${new Date(u.self_excluded_until).toLocaleString('en-US')}`);
  }
  return u;
}

export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== 'admin') throw new HttpError(403, 'Admins only');
  return u;
}
