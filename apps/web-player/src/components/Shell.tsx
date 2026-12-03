'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useMe } from './MeProvider';
import { api, gc, sc } from './client';

const NAV = [
  { href: '/lobby', label: 'Lobby' },
  { href: '/rewards', label: 'Rewards' },
  { href: '/wallet', label: 'Wallet' },
  { href: '/history', label: 'Hands' },
  { href: '/leaderboard', label: 'Leaders' },
  { href: '/account', label: 'Account' },
];

export function Shell({ children, wide = false, requireAuth = true }: { children: React.ReactNode; wide?: boolean; requireAuth?: boolean }) {
  const { me, loading, scEligible } = useMe();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (requireAuth && !loading && !me) router.replace('/'); }, [requireAuth, loading, me, router]);
  useEffect(() => setOpen(false), [path]);
  const logout = async () => { await api('/api/auth/logout', { body: {} }).catch(() => {}); window.location.href = '/'; };
  const nav = me?.role === 'admin' ? [...NAV, { href: '/admin', label: 'Admin' }] : NAV;

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="sticky top-0 z-40 border-b border-line/80 bg-ink/90 backdrop-blur" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className={`mx-auto flex items-center gap-3 px-3 sm:px-5 py-2 ${wide ? 'max-w-[1400px]' : 'max-w-6xl'}`}>
          <Link href={me ? '/lobby' : '/'} className="shrink-0 flex items-center" aria-label="Whiskey Bent lobby">
            <span className="gold-script text-[1.65rem] sm:text-3xl leading-none">Whiskey Bent</span>
          </Link>
          <nav className="hidden lg:flex items-center gap-1 ml-3" aria-label="Main">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className={`caps text-[0.78rem] px-3 py-2 rounded-lg transition ${path?.startsWith(n.href) ? 'text-gold2 bg-panel' : 'text-muted hover:text-cream'}`}>{n.label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {me && (
              <Link href="/wallet" className="flex items-center gap-1.5 sm:gap-2 rounded-full border border-line bg-panel px-2.5 sm:px-3 py-1.5 text-[0.8rem] sm:text-sm" aria-label="Balances">
                <span className="text-gold2 font-semibold whitespace-nowrap" title="Gold Coins">{gc(me.gc)}</span>
                {scEligible && <span className="text-sage font-semibold whitespace-nowrap border-l border-line pl-1.5 sm:pl-2" title="Sweeps Coins">{sc(me.sc)}</span>}
              </Link>
            )}
            {me ? (
              <>
                <button onClick={logout} className="hidden lg:inline-flex btn btn-dark !py-2 !px-3 !text-xs">Sign out</button>
                <button onClick={() => setOpen((o) => !o)} className="lg:hidden btn btn-dark !p-2.5" aria-label="Menu" aria-expanded={open}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} /></svg>
                </button>
              </>
            ) : !loading && path !== '/' ? <Link href="/" className="btn btn-gold !py-2">Sign in</Link> : null}
          </div>
        </div>
        {open && me && (
          <nav className="lg:hidden border-t border-line bg-leather px-3 py-2 grid grid-cols-2 gap-1" aria-label="Mobile">
            {nav.map((n) => <Link key={n.href} href={n.href} className={`caps text-sm px-3 py-3 rounded-lg ${path?.startsWith(n.href) ? 'bg-panel text-gold2' : 'text-cream'}`}>{n.label}</Link>)}
            <Link href="/rules" className="caps text-sm px-3 py-3 rounded-lg text-cream">House Rules</Link>
            <button onClick={logout} className="caps text-sm px-3 py-3 rounded-lg text-left text-muted">Sign out</button>
          </nav>
        )}
      </header>
      <main className={`flex-1 w-full mx-auto px-3 sm:px-5 py-5 sm:py-8 ${wide ? 'max-w-[1400px]' : 'max-w-6xl'}`}>
        {requireAuth && (loading || !me) ? <PageSkeleton /> : children}
      </main>
      <Footer />
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line/70 mt-8 py-6 px-4 text-center text-xs text-dim leading-relaxed" style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}>
      <p>Whiskey Bent Social Poker is free to play for entertainment. Gold Coins have no cash value and cannot be redeemed.</p>
      <p className="mt-1">No purchase necessary. 18+ (or the minimum age in your state). <Link href="/rules" className="underline hover:text-muted">House rules &amp; terms</Link> · <Link href="/account" className="underline hover:text-muted">Take a break</Link></p>
    </footer>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="h-10 w-56 rounded-lg bg-panel" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-40 rounded-2xl bg-panel" />)}</div>
    </div>
  );
}

export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-5 sm:mb-7 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="gold-script text-4xl sm:text-5xl">{title}</h1>
        {sub && <p className="mt-1 text-muted max-w-2xl">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'error' | 'ok'; children: React.ReactNode }) {
  const c = kind === 'error' ? 'border-blood/60 bg-blood/15 text-[#ffd9d2]' : kind === 'ok' ? 'border-sage/60 bg-sage/15 text-[#dff3df]' : 'border-line bg-panel text-muted';
  return <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${c}`}>{children}</div>;
}

export function BotBadge() {
  return <span className="caps ml-1 shrink-0 inline-block rounded bg-[#3d4f63] px-1 py-px text-[0.55rem] font-bold leading-tight text-[#dbe8f6] align-middle" title="Computer player">BOT</span>;
}
