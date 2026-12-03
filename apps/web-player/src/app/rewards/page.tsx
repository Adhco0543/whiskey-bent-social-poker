'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, gc, sc, timeUntil } from '@/components/client';
import { useMe } from '@/components/MeProvider';
import { Notice, PageTitle, Shell } from '@/components/Shell';

export default function Rewards() { return <Shell><Inner /></Shell>; }
function Inner() {
  const { reload } = useMe();
  const [d, setD] = useState<any>(null);
  const [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => setD(await api('/api/rewards')), []);
  useEffect(() => { load(); }, [load]);
  const claim = async () => {
    setBusy(true); setMsg(null);
    try { const r = await api('/api/rewards', { body: {} }); setMsg({ k: 'ok', t: `Day ${r.day} claimed: ${gc(r.gc)}${r.sc ? ` and ${sc(r.sc)}` : ''}.` }); await Promise.all([load(), reload()]); }
    catch (e: any) { setMsg({ k: 'error', t: e.message }); } finally { setBusy(false); }
  };
  if (!d) return <div className="h-64 rounded-2xl bg-panel animate-pulse" />;
  return (
    <>
      <PageTitle title="Daily Rewards" sub="Come back every day to climb the 30-day ladder. Miss a day and the streak starts over." />
      <div className="panel gold-frame p-6 text-center bg-leather">
        <p className="caps text-sm text-muted">{d.canClaim ? `Today is day ${d.day}` : `Day ${d.day} claimed`}</p>
        <p className="text-3xl sm:text-4xl font-semibold text-gold2 mt-2">{gc((d.canClaim ? d.todayReward : d.nextReward).gc)}{(d.canClaim ? d.todayReward : d.nextReward).sc ? <span className="text-sage"> + {sc((d.canClaim ? d.todayReward : d.nextReward).sc)}</span> : null}</p>
        {d.canClaim ? <button className="btn btn-gold mt-5 !px-8 !py-3.5" onClick={claim} disabled={busy}>{busy ? 'Claiming…' : 'Claim reward'}</button>
          : <p className="text-muted mt-3">Next reward in {timeUntil(d.nextResetAt - Date.now())} (resets at midnight UTC).</p>}
        {msg && <div className="mt-4 max-w-md mx-auto"><Notice kind={msg.k}>{msg.t}</Notice></div>}
      </div>
      <div className="mt-6 grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-2">
        {d.schedule.map((s: any) => {
          const done = s.day < d.day || (s.day === d.day && !d.canClaim);
          const today = s.day === d.day && d.canClaim;
          return (
            <div key={s.day} className={`rounded-xl border p-2.5 text-center ${today ? 'border-gold bg-gold/15' : done ? 'border-sage/50 bg-sage/10' : 'border-line bg-panel'} ${s.day === 30 ? 'col-span-3 sm:col-span-5 lg:col-span-6' : ''}`}>
              <p className="caps text-[0.65rem] text-dim">Day {s.day}{done ? ' ✓' : ''}</p>
              <p className="text-sm font-semibold text-gold2">{s.gc.toLocaleString()} GC</p>
              {d.scEligible && <p className="text-xs text-sage">{s.sc.toFixed(2)} SC</p>}
            </div>
          );
        })}
      </div>
    </>
  );
}
