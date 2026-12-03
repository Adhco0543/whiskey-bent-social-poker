'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, chips, gc, short, timeUntil, variantShort, when } from '@/components/client';
import { useMe } from '@/components/MeProvider';
import { Notice, PageTitle, Shell } from '@/components/Shell';

type Tab = 'cash' | 'sng' | 'mtt';

export default function Lobby() {
  return <Shell><LobbyInner /></Shell>;
}

function LobbyInner() {
  const { me, reload } = useMe();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('cash');
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [, force] = useState(0);

  const load = useCallback(async () => {
    try { const d = await api('/api/lobby'); setData(d); setOffset(d.serverNow - Date.now()); } catch (e: any) { setErr(e.message); }
  }, []);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t === 'sng' || t === 'mtt' || t === 'cash') setTab(t);
    load(); const i = setInterval(load, 5000); const j = setInterval(() => force((x) => x + 1), 1000);
    return () => { clearInterval(i); clearInterval(j); };
  }, [load]);
  const now = Date.now() + offset;

  const joinSng = async (tid: string) => {
    setBusy(tid); setErr('');
    try { const r = await api(`/api/sng/${tid}`, { body: {} }); await reload(); router.push(`/tournaments/${r.tournamentId}`); }
    catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  };

  const cash = data?.cash ?? [];
  return (
    <>
      <PageTitle title="The Saloon" sub={`Howdy, ${me?.username}. Pick a game and take a seat.`} right={<Link href="/rewards" className="btn btn-gold">Daily reward</Link>} />
      {data?.mine?.length > 0 && (
        <div className="mb-5 grid gap-2">
          {data.mine.map((m: any) => (
            <Link key={m.id} href={m.table_id ? `/table/${m.table_id}` : `/tournaments/${m.id}`} className="panel flex items-center justify-between gap-3 px-4 py-3 border-gold/60 hover:border-gold">
              <span><span className="caps text-xs text-gold mr-2">{m.status === 'running' ? 'In play' : 'Registered'}</span>{m.name}</span>
              <span className="caps text-xs text-gold2">{m.table_id ? 'Go to table →' : 'View →'}</span>
            </Link>
          ))}
        </div>
      )}
      <div className="flex gap-1 rounded-xl bg-leather border border-line p-1 mb-5 w-full sm:w-auto sm:inline-flex" role="tablist">
        {([['cash', 'Cash games'], ['sng', 'Sit & Go'], ['mtt', 'Tournaments']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); history.replaceState(null, '', `?tab=${k}`); }}
            className={`flex-1 sm:flex-none caps text-xs sm:text-sm px-3 sm:px-5 py-2.5 rounded-lg ${tab === k ? 'bg-panel2 text-gold2' : 'text-muted hover:text-cream'}`}>{l}</button>
        ))}
      </div>
      {err && <div className="mb-4"><Notice kind="error">{err}</Notice></div>}
      {!data ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-44 rounded-2xl bg-panel animate-pulse" />)}</div> : (
        <>
          {tab === 'cash' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cash.map((t: any) => {
                const locked = t.currency === 'SC' && !data.scEligible;
                return (
                  <div key={t.id} className={`panel p-5 flex flex-col ${t.currency === 'SC' ? 'border-sage/50' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="caps text-lg text-gold2 leading-tight">{t.name}</h2>
                      <span className={`caps text-[0.65rem] px-2 py-1 rounded-md font-bold ${t.currency === 'SC' ? 'bg-sage/25 text-[#cfe9cf]' : 'bg-gold/20 text-gold2'}`}>{t.currency === 'SC' ? 'Sweeps' : 'Gold'}</span>
                    </div>
                    <p className="text-sm text-muted mt-1">{variantShort(t.variant)} · Blinds {chips(t.currency, t.sb, { unit: false })}/{chips(t.currency, t.bb)}</p>
                    {t.description && <p className="text-sm text-cream/80 mt-2">{t.description}</p>}
                    <div className="mt-3 flex items-center gap-1" aria-label={`${t.players} of ${t.maxSeats} seats filled`}>
                      {Array.from({ length: t.maxSeats }, (_, i) => <span key={i} className={`h-2.5 flex-1 rounded-full ${i < t.players ? (i < t.people ? 'bg-gold' : 'bg-[#4d6178]') : 'bg-ink border border-line'}`} />)}
                    </div>
                    <p className="text-xs text-dim mt-1.5">{t.people} {t.people === 1 ? 'person' : 'people'}{t.players - t.people > 0 ? ` · ${t.players - t.people} bots` : ''} · {t.maxSeats - t.players} open · Buy-in {chips(t.currency, t.minBuyIn, { unit: false })}–{chips(t.currency, t.maxBuyIn)}</p>
                    <div className="mt-auto pt-4">
                      {locked ? <p className="text-xs text-dim">Sweeps Coins tables aren&apos;t available in your state.</p> :
                        <Link href={`/table/${t.id}`} className={`btn w-full ${t.seatedHere ? 'btn-green' : 'btn-gold'}`}>{t.seatedHere ? 'Back to my seat' : 'Take a seat'}</Link>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {tab === 'sng' && (
            <>
              <p className="text-sm text-muted mb-4 max-w-3xl">Single-table tournaments that start the moment they fill. If the seats don&apos;t fill in time, friendly computer players take the empty chairs so you&apos;re never left waiting. All Sit &amp; Gos use Gold Coins.</p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.sng.map((s: any) => (
                  <div key={s.templateId} className="panel p-5 flex flex-col">
                    <h2 className="caps text-lg text-gold2">{s.name}</h2>
                    <p className="text-sm text-muted mt-1">{variantShort(s.variant)} · {s.seats}-max · {s.levelMinutes}-min levels</p>
                    <dl className="grid grid-cols-3 gap-2 mt-4 text-center">
                      <div className="rounded-lg bg-ink p-2"><dt className="text-[0.65rem] caps text-dim">Buy-in</dt><dd className="text-gold2 font-semibold">{s.buyIn ? short(s.buyIn) : 'Free'}</dd></div>
                      <div className="rounded-lg bg-ink p-2"><dt className="text-[0.65rem] caps text-dim">Prize</dt><dd className="text-gold2 font-semibold">{short(s.prizePool)}</dd></div>
                      <div className="rounded-lg bg-ink p-2"><dt className="text-[0.65rem] caps text-dim">Stack</dt><dd className="font-semibold">{short(s.startingStack)}</dd></div>
                    </dl>
                    <p className="text-xs text-dim mt-3">{s.registered}/{s.seats} registered · bots fill after {s.botFillSeconds}s</p>
                    <div className="mt-auto pt-4">
                      {s.mine && s.openId ? <Link href={`/tournaments/${s.openId}`} className="btn btn-green w-full">You&apos;re registered →</Link> :
                        <button className="btn btn-gold w-full" disabled={busy === s.templateId || (me?.gc ?? 0) < s.buyIn} onClick={() => joinSng(s.templateId)}>
                          {(me?.gc ?? 0) < s.buyIn ? 'Not enough Gold Coins' : busy === s.templateId ? 'Registering…' : `Register · ${s.buyIn ? gc(s.buyIn) : 'Free'}`}
                        </button>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {tab === 'mtt' && (
            <div className="panel overflow-hidden">
              {data.mtt.length === 0 ? <p className="p-6 text-muted">No tournaments on the schedule right now. Check back shortly.</p> : (
                <ul className="divide-y divide-line">
                  {data.mtt.map((t: any) => {
                    const startMs = new Date(t.startAt).getTime();
                    return (
                      <li key={t.id}>
                        <Link href={`/tournaments/${t.id}`} className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-1 px-4 sm:px-5 py-4 hover:bg-panel2/60">
                          <div className="min-w-0 flex-1">
                            <p className="caps text-gold2 truncate">{t.name} {t.mine && <span className="ml-1 text-[0.65rem] rounded bg-sage/30 px-1.5 py-0.5 text-[#d8f0d8]">Registered</span>}</p>
                            <p className="text-sm text-muted">{variantShort(t.variant)} · {t.buyIn ? gc(t.buyIn) : 'Freeroll'} · {short(t.startingStack)} chips · {t.levelMinutes}-min levels{t.guarantee ? ` · ${short(t.guarantee)} GTD` : ''}</p>
                          </div>
                          <div className="text-right text-sm">
                            <p className="font-semibold">{t.status === 'registering' ? <span className="text-gold2">Starts in {timeUntil(startMs - now)}</span> : t.status === 'running' ? <span className="text-sage">Running · {t.remaining} left</span> : <span className="text-dim">Finished</span>}</p>
                            <p className="text-dim text-xs">{when(t.startAt)} · {t.entrants} entrants · Prize {short(t.prizePool)}</p>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
