'use client';

export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }

export async function api<T = any>(path: string, init?: { method?: string; body?: any }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? (init?.body !== undefined ? 'POST' : 'GET'),
    headers: init?.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store', credentials: 'same-origin',
  });
  let data: any = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  return data as T;
}

/** Table chips: GC chips are whole Gold Coins; SC chips are hundredths of a Sweeps Coin. */
export function chips(currency: string, n: number | null | undefined, opts: { unit?: boolean } = {}) {
  const v = Number(n ?? 0);
  const unit = opts.unit === false ? '' : currency === 'SC' ? ' SC' : currency === 'GC' ? ' GC' : '';
  if (currency === 'SC') return `${(v / 100).toFixed(2)}${unit}`;
  return `${v.toLocaleString('en-US')}${unit}`;
}
export const gc = (n: number | string) => `${Number(n).toLocaleString('en-US')} GC`;
export const sc = (n: number | string) => `${Number(n).toFixed(2)} SC`;
export const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}K` : n.toLocaleString('en-US'));
export const variantName = (v: string) => (v === 'PLO' ? 'Pot-Limit Omaha' : "No-Limit Hold'em");
export const variantShort = (v: string) => (v === 'PLO' ? 'PLO' : 'NLH');

export function timeUntil(ms: number) {
  if (ms <= 0) return 'now';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s % 60}s`;
  return `${s}s`;
}
export const when = (d: string | number | Date) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
