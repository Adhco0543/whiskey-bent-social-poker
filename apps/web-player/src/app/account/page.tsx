'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/components/client';
import { useMe } from '@/components/MeProvider';
import { Notice, PageTitle, Shell } from '@/components/Shell';

export default function Account() { return <Shell><Inner /></Shell>; }
function Inner() {
  const { me, reload } = useMe();
  const [period, setPeriod] = useState('24h');
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [pwMsg, setPwMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null);
  const excluded = me?.selfExcludedUntil && new Date(me.selfExcludedUntil) > new Date();
  const takeBreak = async () => {
    try { const r = await api('/api/account', { body: { action: 'self_exclude', period } }); setMsg({ k: 'ok', t: `Your break is set until ${new Date(r.until).toLocaleString()}.` }); setConfirm(false); reload(); }
    catch (e: any) { setMsg({ k: 'error', t: e.message }); }
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault(); setPwMsg(null);
    try { await api('/api/account', { body: { action: 'password', ...pw } }); setPwMsg({ k: 'ok', t: 'Password updated.' }); setPw({ current: '', next: '' }); }
    catch (x: any) { setPwMsg({ k: 'error', t: x.message }); }
  };
  return (
    <>
      <PageTitle title="Account" />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-5">
          <h2 className="caps text-gold mb-3">Profile</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-dim">Table name</dt><dd>{me?.username}</dd>
            <dt className="text-dim">Email</dt><dd className="break-all">{me?.email}</dd>
            <dt className="text-dim">State</dt><dd>{me?.stateName}</dd>
            <dt className="text-dim">Member since</dt><dd>{me && new Date(me.createdAt).toLocaleDateString()}</dd>
            {me?.role === 'admin' && <><dt className="text-dim">Role</dt><dd><Link href="/admin" className="underline text-gold2">Administrator</Link></dd></>}
          </dl>
          <h2 className="caps text-gold mt-7 mb-3">Change password</h2>
          <form onSubmit={changePw} className="space-y-3">
            <input className="input" type="password" autoComplete="current-password" placeholder="Current password" aria-label="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
            <input className="input" type="password" autoComplete="new-password" placeholder="New password (10+ characters)" aria-label="New password" minLength={10} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
            {pwMsg && <Notice kind={pwMsg.k}>{pwMsg.t}</Notice>}
            <button className="btn btn-dark">Update password</button>
          </form>
        </section>
        <section className="panel p-5">
          <h2 className="caps text-gold mb-2">Take a break</h2>
          <p className="text-sm text-muted">Need some time away? Lock yourself out of all tables, tournaments and rewards for a set period. You can still sign in to view your account. A break can&apos;t be shortened once it starts.</p>
          {excluded ? <div className="mt-4"><Notice kind="ok">You&apos;re on a break until {new Date(me!.selfExcludedUntil!).toLocaleString()}.</Notice></div> : (
            <div className="mt-4 space-y-3">
              <select className="input" value={period} onChange={(e) => { setPeriod(e.target.value); setConfirm(false); }} aria-label="Break length">
                <option value="24h">24 hours</option><option value="7d">7 days</option><option value="30d">30 days</option><option value="180d">6 months</option><option value="365d">1 year</option>
              </select>
              {!confirm ? <button className="btn btn-dark" onClick={() => setConfirm(true)}>Start my break</button> : (
                <div className="rounded-xl border border-blood/60 p-3 space-y-2">
                  <p className="text-sm">Are you sure? You won&apos;t be able to play until the break ends.</p>
                  <div className="flex gap-2"><button className="btn btn-red" onClick={takeBreak}>Yes, start break</button><button className="btn btn-dark" onClick={() => setConfirm(false)}>Cancel</button></div>
                </div>
              )}
            </div>
          )}
          {msg && <div className="mt-3"><Notice kind={msg.k}>{msg.t}</Notice></div>}
          <p className="text-sm text-muted mt-6">If gaming stops being fun, free and confidential help is available 24/7 from the National Problem Gambling Helpline: call or text <a href="tel:18005224700" className="underline text-cream">1-800-522-4700</a>.</p>
        </section>
      </div>
    </>
  );
}
