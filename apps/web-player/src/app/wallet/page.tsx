'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, gc, sc, when } from '@/components/client';
import { useMe } from '@/components/MeProvider';
import { Notice, PageTitle, Shell } from '@/components/Shell';

const KIND: Record<string, string> = {
  signup_bonus: 'Welcome bonus', daily_reward: 'Daily reward', monthly_reward: '30-day reward', free_refill: 'Free refill', buy_in: 'Table buy-in',
  top_up: 'Added chips', cashout: 'Left table', tournament_buy_in: 'Tournament buy-in', tournament_refund: 'Tournament refund',
  tournament_prize: 'Tournament prize', admin_adjustment: 'Adjustment by staff',
};

export default function Wallet() { return <Shell><Inner /></Shell>; }
function Inner() {
  const { me, scEligible, refill, reload } = useMe();
  const [d, setD] = useState<any>(null);
  const [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null);
  const load = useCallback(async () => setD(await api('/api/wallet')), []);
  useEffect(() => { load(); }, [load]);
  const doRefill = async () => {
    setMsg(null);
    try { const r = await api('/api/wallet/refill', { body: {} }); setMsg({ k: 'ok', t: `Topped up ${gc(r.amount)}. Good luck out there.` }); await Promise.all([load(), reload()]); }
    catch (e: any) { setMsg({ k: 'error', t: e.message }); }
  };
  return (
    <>
      <PageTitle title="Wallet" sub="Your Gold Coins and Sweeps Coins, and every transaction." />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel p-5">
          <p className="caps text-xs text-dim">Gold Coins</p>
          <p className="text-4xl font-semibold text-gold2 mt-1">{(me?.gc ?? 0).toLocaleString()}</p>
          <p className="text-sm text-muted mt-2">For fun only. No cash value.</p>
          <button className="btn btn-gold mt-4" onClick={doRefill} disabled={(me?.gc ?? 0) >= (refill?.threshold ?? 0)}>Free refill to {gc(refill?.amount ?? 0)}</button>
          <p className="text-xs text-dim mt-2">Available when you&apos;re under {gc(refill?.threshold ?? 0)}, once every {refill?.hours ?? 4} hours.</p>
        </div>
        <div className="panel p-5">
          <p className="caps text-xs text-dim">Sweeps Coins</p>
          <p className="text-4xl font-semibold text-sage mt-1">{(me?.sc ?? 0).toFixed(2)}</p>
          {scEligible ? <p className="text-sm text-muted mt-2">Earned free through daily rewards and the welcome bonus. Playable at Sweeps tables, which seat people only.</p>
            : <p className="text-sm text-muted mt-2">Sweeps Coins play isn&apos;t offered in {me?.stateName}.</p>}
          <Notice>Redemptions are not available yet. Sweeps Coins can&apos;t be exchanged for prizes at this time.</Notice>
        </div>
      </div>
      {msg && <div className="mt-4"><Notice kind={msg.k}>{msg.t}</Notice></div>}
      <h2 className="caps text-gold mt-8 mb-3">Recent activity</h2>
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm min-w-[520px]">
          <thead><tr className="text-left text-dim caps text-xs"><th className="px-4 py-2.5">When</th><th>Type</th><th>Details</th><th className="text-right px-4">Amount</th><th className="text-right px-4">Balance</th></tr></thead>
          <tbody>
            {!d ? <tr><td colSpan={5} className="px-4 py-6 text-dim">Loading…</td></tr> : d.ledger.length === 0 ? <tr><td colSpan={5} className="px-4 py-6 text-dim">No activity yet.</td></tr> :
              d.ledger.map((l: any) => {
                const a = Number(l.amount);
                return (
                  <tr key={l.id} className="border-t border-line/60">
                    <td className="px-4 py-2 whitespace-nowrap text-muted">{when(l.created_at)}</td>
                    <td className="whitespace-nowrap">{KIND[l.kind] ?? l.kind}</td>
                    <td className="text-muted max-w-[220px] truncate">{l.note ?? ''}</td>
                    <td className={`text-right px-4 whitespace-nowrap font-semibold ${a >= 0 ? 'text-sage' : 'text-[#e9a090]'}`}>{a >= 0 ? '+' : ''}{l.currency === 'SC' ? sc(a) : gc(a)}</td>
                    <td className="text-right px-4 whitespace-nowrap text-muted">{l.currency === 'SC' ? sc(l.balance_after) : gc(l.balance_after)}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </>
  );
}
