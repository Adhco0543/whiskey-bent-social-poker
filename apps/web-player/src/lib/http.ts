import { NextResponse } from 'next/server';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const ok = (data: any, init?: ResponseInit) => NextResponse.json(data, init);
export const fail = (status: number, message: string) => NextResponse.json({ error: message }, { status });

export function handler<A extends any[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e: any) {
      if (e instanceof HttpError) return fail(e.status, e.message);
      if (e?.name === 'ActionError') return fail(400, e.message);
      if (e?.code === '23505') return fail(409, 'That is already taken');
      console.error(e);
      return fail(500, 'Something went wrong. Please try again.');
    }
  };
}

export async function body<T = any>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { return {} as T; }
}
