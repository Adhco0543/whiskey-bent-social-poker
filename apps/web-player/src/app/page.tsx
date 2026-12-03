'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/components/client';
import { useMe } from '@/components/MeProvider';
import { Footer, Notice } from '@/components/Shell';
import { US_STATES } from '@/lib/states';

export default function Home() {
  const { me, loading, reload } = useMe();
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  useEffect(() => { if (!loading && me) router.replace('/lobby'); }, [loading, me, router]);

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <section className="relative">
        <picture>
          <source media="(max-width: 700px)" srcSet="/hero-sm.webp" />
          <img src="/hero.webp" alt="Whiskey Bent Social Poker — gold script lettering with a bourbon bottle, cowboy hat, aces and poker chips" className="w-full max-h-[62vh] object-cover object-center" width={1774} height={887} />
        </picture>
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink to-transparent" />
      </section>

      <main className="relative -mt-6 sm:-mt-16 mx-auto w-full max-w-6xl px-4 grid gap-8 lg:grid-cols-[1.1fr_1fr] items-start">
        <div className="pt-4 lg:pt-20 order-2 lg:order-1">
          <h1 className="caps text-2xl sm:text-3xl text-gold2 leading-snug">Pull up a chair, partner.</h1>
          <p className="mt-3 text-lg text-cream/90 max-w-xl leading-relaxed">
            Free-to-play social poker with a Western soul. Ring games, Sit &amp; Gos and multi-table tournaments in No-Limit Hold&apos;em and Pot-Limit Omaha, open any hour.
          </p>
          <ul className="mt-6 grid sm:grid-cols-2 gap-3 max-w-xl">
            {[
              ['10,000 Gold Coins', 'to start, plus free refills when you run dry'],
              ['Daily rewards', 'a 30-day login ladder that builds every day'],
              ['Tournaments', 'Sit & Gos on demand and scheduled multi-table events'],
              ['Fair deal', 'cryptographic shuffle and full hand histories'],
            ].map(([a, b]) => (
              <li key={a} className="panel p-4"><p className="caps text-sm text-gold">{a}</p><p className="text-sm text-muted mt-1">{b}</p></li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-dim max-w-xl">Gold Coins are for fun and have no cash value. No purchase is necessary to play. See the <Link className="underline" href="/rules">house rules</Link>.</p>
        </div>

        <div className="order-1 lg:order-2 panel gold-frame !rounded-2xl p-5 sm:p-7 bg-leather">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink p-1 mb-5" role="tablist">
            {(['signup', 'login'] as const).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                className={`caps text-sm py-2.5 rounded-lg transition ${mode === m ? 'bg-panel2 text-gold2' : 'text-muted'}`}>{m === 'signup' ? 'Join the table' : 'Sign in'}</button>
            ))}
          </div>
          {mode === 'signup' ? <SignUp onDone={async () => { await reload(); router.push('/lobby'); }} /> : <Login onDone={async () => { await reload(); router.push('/lobby'); }} />}
        </div>
      </main>
      <Footer />
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api('/api/auth/login', { body: { email, password } }); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div><label className="label" htmlFor="le">Email</label><input id="le" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div><label className="label" htmlFor="lp">Password</label><input id="lp" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      {err && <Notice kind="error">{err}</Notice>}
      <button className="btn btn-gold w-full !py-3" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}

function SignUp({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ email: '', username: '', password: '', state: '', birthDate: '', agree: false });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (f.password.length < 10) return setErr('Password must be at least 10 characters');
    setBusy(true);
    try { await api('/api/auth/signup', { body: f }); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div><label className="label" htmlFor="se">Email</label><input id="se" className="input" type="email" autoComplete="email" required value={f.email} onChange={(e) => set('email', e.target.value)} /></div>
      <div><label className="label" htmlFor="su">Table name</label><input id="su" className="input" autoComplete="username" required pattern="[A-Za-z0-9_]{3,20}" title="3–20 letters, numbers or underscores" value={f.username} onChange={(e) => set('username', e.target.value)} placeholder="DustyRoads" /></div>
      <div><label className="label" htmlFor="sp">Password</label><input id="sp" className="input" type="password" autoComplete="new-password" required minLength={10} value={f.password} onChange={(e) => set('password', e.target.value)} /><p className="text-xs text-dim mt-1">At least 10 characters.</p></div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="ss">State</label>
          <select id="ss" className="input" required value={f.state} onChange={(e) => set('state', e.target.value)}>
            <option value="">Choose…</option>
            {US_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select></div>
        <div><label className="label" htmlFor="sb">Birth date</label><input id="sb" className="input" type="date" required value={f.birthDate} onChange={(e) => set('birthDate', e.target.value)} /></div>
      </div>
      <label className="flex items-start gap-3 text-sm text-muted">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-[#e3b65a]" checked={f.agree} onChange={(e) => set('agree', e.target.checked)} required />
        <span>I am of legal age in my state and agree to the <Link href="/rules" className="underline text-cream" target="_blank">house rules and terms</Link>.</span>
      </label>
      {err && <Notice kind="error">{err}</Notice>}
      <button className="btn btn-gold w-full !py-3" disabled={busy}>{busy ? 'Saddling up…' : 'Claim 10,000 free Gold Coins'}</button>
    </form>
  );
}
