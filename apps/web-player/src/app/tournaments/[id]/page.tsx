'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, gc, short, timeUntil, variantName, when } from '@/components/client';
import { useMe } from '@/components/MeProvider';
import { BotBadge, Notice, PageTitle, Shell } from '@/components/Shell';

export default function TournamentPage() { return <Shell><Inner /></Shell>; }

function Inner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me, reload } = useMe();
  const [t, setT] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0);
  const [, force] = useState(0);
  const [autoJump, setAutoJump] = useState(true);

  const load = useCallback(async () => {
    try { const d = await api(`/api/tournaments/${id}`); setT(d); setOffset(d.serverNow - Date.now()); } catch (e: any) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); const i = setInterval(load, 2500); const j = setInterval(() => force((x) => x + 1), 1000); return () => { clearInterval(i); clearInterval(j); }; }, [load]);
  useEffect(() => {
    if (autoJump && t?.status === 'running' && t.me?.tableId && !t.me.place) router.push(`/table/${t.me.tableId}`);
  }, [t, autoJump, router]);

  const act = async (action: string) => {
    setBusy(true); setErr('');
    try { await api(`/api/tournaments/${id}`, { body: { action } }); await Promise.all([load(), reload()]); if (action === 'unregister') setAutoJump(false); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  if (!t) return err ? <Notice kind="error">{err}</Notice> : <div className="h-64 rounded-2xl bg-panel animate-pulse" />;
  const now = Date.now() + offset;
  const registered = !!t.me;
  const canReg = !registered && (t.status === 'registering' || t.lateRegOpen);
  const lvl = t.levels[(t.level ?? 1) - 1];

  return (
    <>
      <PageTitle title={t.name} sub={`${t.kind === 'sng' ? 'Sit & Go' : 'Multi-table tournament'} · ${variantName(t.variant)} · ${t.buyIn ? gc(t.buyIn) : 'Freeroll'}`}
        right={<Link href={`/lobby?tab=${t.kind}`} className="btn btn-dark">← Lobby</Link>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="panel p-5 lg:col-span-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            {[
              ['Status', t.status === 'registering' ? (t.kind === 'mtt' ? `Starts in ${timeUntil(new Date(t.startAt).getTime() - now)}` : 'Registering') : t.status === 'running' ? 'Running' : t.status === 'complete' ? 'Finished' : 'Cancelled'],
              ['Prize pool', gc(t.prizePool)],
              ['Players', t.status === 'running' ? `${t.remaining} / ${t.entrants}` : `${t.entrants}${t.maxPlayers ? ` / ${t.maxPlayers}` : ''}`],
              ['Level', t.status === 'running' && lvl ? `${t.level}: ${lvl.sb}/${lvl.bb}` : `${t.levelMinutes} min`],
            ].map(([k, val]) => <div key={k} className="rounded-xl bg-ink p-3"><p className="caps text-[0.65rem] text-dim">{k}</p><p className="font-semibold text-gold2 mt-0.5">{val}</p></div>)}
          </div>
          {t.status === 'running' && t.nextLevelAt && <p className="text-sm text-muted mt-3 text-center">Blinds go up in {timeUntil(t.nextLevelAt - now)}</p>}
          {t.kind === 'mtt' && t.status === 'registering' && <p className="text-sm text-muted mt-3 text-center">Starts {when(t.startAt)}{t.lateRegLevels ? ` · late registration through level ${t.lateRegLevels}` : ''}{t.guarantee ? ` · ${gc(t.guarantee)} guaranteed` : ''}</p>}
          {err && <div className="mt-4"><Notice kind="error">{err}</Notice></div>}
          <div className="mt-5 flex flex-wrap gap-2 justify-center">
            {canReg && <button className="btn btn-gold" disabled={busy || (me?.gc ?? 0) < t.buyIn} onClick={() => act('register')}>{t.lateRegOpen ? 'Late register' : 'Register'} · {t.buyIn ? gc(t.buyIn) : 'Free'}</button>}
            {registered && t.status === 'registering' && <>
              <button className="btn btn-dark" disabled={busy} onClick={() => act('unregister')}>Unregister</button>
              {t.kind === 'sng' && <button className="btn btn-green" disabled={busy} onClick={() => act('start')}>Start now with bots</button>}
            </>}
            {registered && t.status === 'running' && t.me.tableId && !t.me.place && <Link href={`/table/${t.me.tableId}`} className="btn btn-gold">Go to my table</Link>}
            {t.me?.place && <Notice kind="ok">You finished #{t.me.place}{t.me.prize > 0 ? ` and won ${gc(t.me.prize)}` : ''}.</Notice>}
          </div>
          {registered && t.kind === 'sng' && t.status === 'registering' && <p className="text-xs text-dim text-center mt-2">&ldquo;Start now&rdquo; fills the empty seats with computer players and deals right away.</p>}

          <h2 className="caps text-gold mt-7 mb-2">Payouts</h2>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-dim caps text-xs"><th className="py-1.5">Place</th><th>Prize</th></tr></thead>
            <tbody>{t.payouts.map((p: number, i: number) => <tr key={i} className="border-t border-line/60"><td className="py-1.5">{i + 1}</td><td className="text-gold2">{gc(p)}</td></tr>)}</tbody>
          </table></div>

          <h2 className="caps text-gold mt-7 mb-2">Blind structure</h2>
          <div className="max-h-72 overflow-y-auto scrollbar-thin"><table className="w-full text-sm">
            <thead className="sticky top-0 bg-panel"><tr className="text-left text-dim caps text-xs"><th className="py-1.5">Level</th><th>Blinds</th><th>Ante</th><th>Minutes</th></tr></thead>
            <tbody>{t.levels.map((l: any, i: number) => (
              <tr key={i} className={`border-t border-line/60 ${t.status === 'running' && t.level === i + 1 ? 'bg-gold/15 text-gold2' : ''}`}><td className="py-1.5">{i + 1}</td><td>{l.sb.toLocaleString()}/{l.bb.toLocaleString()}</td><td>{l.ante || '–'}</td><td>{t.levelMinutes}</td></tr>
            ))}</tbody>
          </table></div>
        </section>

        <section className="panel p-5">
          <h2 className="caps text-gold mb-3">Entrants ({t.entrants})</h2>
          {t.tables.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5">{t.tables.map((x: any) => <Link key={x.id} href={`/table/${x.id}`} className="text-xs rounded-md bg-ink border border-line px-2 py-1 hover:border-gold">{x.name} ({x.players})</Link>)}</div>}
          <ol className="text-sm divide-y divide-line/60 max-h-[520px] overflow-y-auto scrollbar-thin">
            {t.entries.length === 0 && <li className="py-2 text-dim">Nobody yet. Be the first.</li>}
            {t.entries.map((e: any, i: number) => (
              <li key={i} className={`py-2 flex justify-between gap-2 ${e.isMe ? 'text-gold2' : ''}`}>
                <span className="truncate">{e.place ? <span className="text-dim mr-1">#{e.place}</span> : null}{e.name}{e.isBot && <BotBadge />}</span>
                <span className="text-muted whitespace-nowrap">{e.place ? (e.prize > 0 ? gc(e.prize) : 'Out') : e.stack !== null ? short(e.stack) : ''}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
