'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, chips, timeUntil, variantName } from '@/components/client';
import { useMe } from '@/components/MeProvider';
import { PlayingCard, useFourColor } from '@/components/Cards';
import { BotBadge, Notice } from '@/components/Shell';

/* Seat layout on an ellipse; my seat is always rotated to the bottom. */
function seatPos(p: number, n: number, portrait: boolean) {
  const a = Math.PI / 2 + (p * 2 * Math.PI) / n;
  const rx = portrait ? 37 : 44, ry = portrait ? 43 : 41;
  return { x: 50 + rx * Math.cos(a), y: 50 + ry * Math.sin(a) };
}

function fmtLog(currency: string, text: string) {
  if (currency !== 'SC') return text.replace(/\b(\d{4,})\b/g, (m) => Number(m).toLocaleString('en-US'));
  return text.replace(/(blind |ante |calls |raises to |bets |wins |returned |uncalled |All-in |Call |Raise |Bet |Wins |SB |BB )(\d+)/g, (_m, a, n) => a + (Number(n) / 100).toFixed(2));
}

export default function TablePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me, loading, reload: reloadMe, scEligible } = useMe();
  const [v, setV] = useState<any>(null);
  const [err, setErr] = useState('');
  const [offset, setOffset] = useState(0);
  const [, tick] = useState(0);
  const [buyIn, setBuyIn] = useState<{ seat: number } | null>(null);
  const [rebuy, setRebuy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [preFold, setPreFold] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [sending, setSending] = useState(false);
  const [fourColor, toggle4] = useFourColor();
  const lastHand = useRef<number | null>(null);

  useEffect(() => { if (!loading && !me) router.replace('/'); }, [loading, me, router]);
  useEffect(() => {
    const m = window.matchMedia('(max-aspect-ratio: 4/5)');
    const f = () => setPortrait(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api(`/api/tables/${id}`);
      setV(d); setOffset(d.serverNow - Date.now()); setErr('');
      if (d.hand?.no !== lastHand.current) { if (lastHand.current !== null) reloadMe(); lastHand.current = d.hand?.no ?? null; }
      if (d.myEntry?.tableId && d.myEntry.tableId !== d.id && d.myEntry.tournamentStatus === 'running') router.replace(`/table/${d.myEntry.tableId}`);
    } catch (e: any) { setErr(e.message); }
  }, [id, router, reloadMe]);
  useEffect(() => { load(); const i = setInterval(load, 1000); const j = setInterval(() => tick((x) => x + 1), 250); return () => { clearInterval(i); clearInterval(j); }; }, [load]);

  const send = useCallback(async (type: string, amount?: number) => {
    setSending(true);
    try { await api(`/api/tables/${id}`, { body: { type, amount } }); await load(); if (['leave', 'rebuy'].includes(type)) reloadMe(); }
    catch (e: any) { setErr(e.message); } finally { setSending(false); }
  }, [id, load, reloadMe]);

  // Pre-action: check/fold when my turn arrives
  const legal = v?.me?.legal;
  useEffect(() => {
    if (!legal || !preFold || sending) return;
    setPreFold(false);
    send(legal.canCheck ? 'check' : 'fold');
  }, [legal, preFold, sending, send]);
  useEffect(() => { setPreFold(false); }, [v?.hand?.no]);

  const now = Date.now() + offset;
  const n = v?.maxSeats ?? 6;
  const mySeat = v?.me?.seat ?? null;
  const rot = mySeat ?? 0;
  const cur = v?.currency ?? 'GC';
  const h = v?.hand;
  const live = h && h.street !== 'complete';
  const winners = useMemo(() => new Set<number>((h && h.street === 'complete' && h.pots ? h.pots.flatMap((p: any) => p.returned ? [] : p.winners.map((w: any) => w.seat)) : [])), [h]);
  const isTourney = v?.kind !== 'cash' && !!v?.tournamentId;
  const emptySeats = v?.seats?.filter((s: any) => !s.occupied).length ?? 0;
  const canSit = v && !v.me && v.kind === 'cash' && v.status === 'open' && !(cur === 'SC' && !scEligible);
  const balanceChips = cur === 'SC' ? Math.round((me?.sc ?? 0) * 100) : me?.gc ?? 0;

  if (!v) return (
    <div className="min-h-[100dvh] grid place-items-center p-6 text-center">
      {err ? <div className="space-y-3"><Notice kind="error">{err}</Notice><Link href="/lobby" className="btn btn-dark">Back to lobby</Link></div> : <p className="caps text-gold animate-pulse">Shuffling up…</p>}
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex flex-col bg-ink" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      {/* Top bar */}
      <header className="flex items-center gap-2 px-2 sm:px-4 py-2 border-b border-line/70 bg-leather/90">
        <Link href={isTourney ? `/tournaments/${v.tournamentId}` : '/lobby'} className="btn btn-dark !px-3 !py-2 !text-xs" aria-label="Back">←<span className="hidden sm:inline"> {isTourney ? 'Tournament' : 'Lobby'}</span></Link>
        <div className="min-w-0 flex-1">
          <p className="caps text-gold2 text-sm sm:text-base truncate leading-tight">{v.name}</p>
          <p className="text-[0.7rem] sm:text-xs text-muted truncate">{variantName(v.variant)} · {chips(cur, v.sb, { unit: false })}/{chips(cur, v.bb)}{v.ante ? ` · ante ${chips(cur, v.ante, { unit: false })}` : ''}</p>
        </div>
        <button onClick={toggle4} className={`btn !px-2.5 !py-2 !text-[0.65rem] ${fourColor ? 'btn-gold' : 'btn-dark'}`} aria-pressed={fourColor} title="Four-color deck">4-color</button>
        <button onClick={() => setShowLog((s) => !s)} className="btn btn-dark !px-2.5 !py-2 !text-[0.65rem] xl:hidden" aria-expanded={showLog}>Log</button>
        <span className="hidden sm:inline text-sm text-gold2 font-semibold whitespace-nowrap">{cur === 'SC' ? `${(me?.sc ?? 0).toFixed(2)} SC` : `${(me?.gc ?? 0).toLocaleString()} GC`}</span>
      </header>

      {isTourney && v.clock && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-0.5 px-3 py-1.5 text-xs sm:text-sm bg-panel border-b border-line">
          <span className="caps text-gold">{v.tournament?.name}</span>
          <span>Level {v.clock.index + 1}: {v.clock.sb}/{v.clock.bb}{v.clock.ante ? ` (${v.clock.ante})` : ''}</span>
          <span className="text-muted">Next level {timeUntil(v.clock.nextAt - now)}</span>
          <span className="text-muted">{v.tournament?.remaining}/{v.tournament?.entrants} left</span>
        </div>
      )}
      {v.myEntry?.place && (
        <div className="px-3 py-2 text-center text-sm bg-gold/15 border-b border-gold/40">
          You finished <b>#{v.myEntry.place}</b>{v.myEntry.prize > 0 ? <> and won <b className="text-gold2">{v.myEntry.prize.toLocaleString()} GC</b></> : ''}. <Link href={`/tournaments/${v.tournamentId}`} className="underline">Results</Link>
        </div>
      )}
      {v.status !== 'open' && !v.myEntry?.place && (
        <div className="px-3 py-2 text-center text-sm bg-panel border-b border-line">This table has closed. {isTourney && <Link href={`/tournaments/${v.tournamentId}`} className="underline">Back to the tournament</Link>}</div>
      )}

      <div className="flex-1 flex min-h-0">
        <div className="flex-1 flex flex-col min-w-0">
          {/* Table */}
          <div className="flex-1 grid place-items-center px-1 sm:px-6 py-2 sm:py-3">
            <div className={`relative w-full ${portrait ? 'max-w-[460px] aspect-[3/4.1]' : 'max-w-[1000px] aspect-[16/9.2]'}`}
              style={{ width: portrait ? `min(100%, calc((100dvh - ${isTourney ? 290 : 250}px) * 3 / 4.1))` : `min(100%, calc((100dvh - ${isTourney ? 230 : 190}px) * 16 / 9.2))` }}>
              <div className={`felt absolute rounded-[50%] ${portrait ? 'inset-x-[11%] inset-y-[9%]' : 'inset-x-[9%] inset-y-[12%]'}`}>
                <div className="absolute inset-0 grid place-items-center pointer-events-none">
                  <span className="gold-script text-3xl sm:text-5xl opacity-[0.13] select-none">Whiskey Bent</span>
                </div>
              </div>
              {/* Board & pot */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-2 z-10">
                {h && h.pot > 0 && (
                  <div className="rounded-full bg-ink/75 border border-gold/40 px-3 py-1 text-xs sm:text-sm text-gold2 font-semibold whitespace-nowrap flex items-center gap-1.5">
                    <span className="chip" /> Pot {chips(cur, live ? h.potBeforeStreet || h.pot : h.pot, { unit: false })}
                  </div>
                )}
                <div className="flex gap-1 sm:gap-1.5 min-h-[62px] sm:min-h-[82px]">
                  {(h?.board ?? []).map((c: string, i: number) => <PlayingCard key={`${h.no}-${i}`} card={c} size="md" fourColor={fourColor} />)}
                </div>
                {h?.street === 'complete' && h.pots && (
                  <div className="text-center text-[0.7rem] sm:text-sm text-cream bg-ink/80 rounded-lg px-2 py-1 max-w-[260px] sm:max-w-sm">
                    {h.pots.filter((p: any) => !p.returned).slice(0, 2).map((p: any, i: number) => (
                      <p key={i}>{p.winners.map((w: any) => w.name).join(' & ')} {p.winners.length > 1 ? 'split' : 'wins'} {chips(cur, p.amount, { unit: false })}{p.winners[0]?.hand ? ` · ${p.winners[0].hand}` : ''}</p>
                    ))}
                  </div>
                )}
                {!live && v.status === 'open' && v.seats.filter((s: any) => s.occupied && !s.sittingOut && s.stack > 0).length < 2 && (
                  <p className="text-xs sm:text-sm text-cream/80 bg-ink/70 rounded-lg px-3 py-1">Waiting for players…</p>
                )}
              </div>

              {v.seats.map((s: any) => {
                const p = (s.index - rot + n) % n;
                const pos = seatPos(p, n, portrait);
                const betPos = { x: 50 + (pos.x - 50) * 0.58, y: 50 + (pos.y - 50) * 0.55 };
                const acting = live && h.toAct === s.index;
                const remain = acting ? Math.max(0, h.deadline - now) : 0;
                const pct = acting ? Math.min(100, (remain / (v.actionMs || 20000)) * 100) : 0;
                const isDealer = h && h.dealer === s.index;
                if (!s.occupied) {
                  return (
                    <div key={s.index} className="absolute -translate-x-1/2 -translate-y-1/2 z-20" style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                      {canSit ? (
                        <button onClick={() => setBuyIn({ seat: s.index })} className="caps rounded-full border-2 border-dashed border-gold/60 bg-ink/70 text-gold2 text-[0.65rem] sm:text-xs w-[64px] h-[64px] sm:w-[76px] sm:h-[76px] hover:bg-panel">Sit here</button>
                      ) : <div className="rounded-full border border-line/60 bg-ink/40 w-[52px] h-[52px] sm:w-[64px] sm:h-[64px] grid place-items-center text-[0.6rem] text-dim caps">Open</div>}
                    </div>
                  );
                }
                const showFace = s.cards && s.cards.length;
                const isWinner = winners.has(s.index);
                return (
                  <div key={s.index}>
                    {s.committed > 0 && (
                      <div className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex items-center gap-1 rounded-full bg-ink/80 px-2 py-0.5 text-[0.7rem] sm:text-xs text-cream font-semibold whitespace-nowrap" style={{ left: `${betPos.x}%`, top: `${betPos.y}%` }}>
                        <span className="chip !w-3 !h-3" />{chips(cur, s.committed, { unit: false })}
                      </div>
                    )}
                    <div className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center ${s.isMe ? 'z-30' : 'z-20'}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                      <div className={`flex ${s.cards?.length === 4 ? '-space-x-5 sm:-space-x-4' : '-space-x-2'} mb-[-14px] ${s.folded ? 'opacity-40' : ''}`}>
                        {showFace ? s.cards.map((c: string, i: number) => <PlayingCard key={`${h?.no}-${i}`} card={c} size={s.isMe ? 'lg' : 'sm'} fourColor={fourColor} />)
                          : Array.from({ length: s.cardCount }, (_, i) => <PlayingCard key={`${h?.no}-${i}`} size="xs" />)}
                      </div>
                      <div className={`relative rounded-xl border bg-gradient-to-b from-panel2 to-leather px-2 py-1 min-w-[78px] sm:min-w-[112px] max-w-[104px] sm:max-w-[150px] text-center shadow-lg ${acting ? 'border-gold2' : s.isMe ? 'border-gold/70' : 'border-line'} ${isWinner ? 'win-glow' : ''} ${s.sittingOut ? 'opacity-60' : ''}`}>
                        <p className="flex items-center justify-center gap-0.5 text-[0.72rem] sm:text-sm font-semibold leading-tight pt-0.5"><span className="truncate max-w-[60px] sm:max-w-[110px]">{s.name}</span>{s.isBot && <BotBadge />}</p>
                        <p className="text-[0.72rem] sm:text-sm text-gold2 font-semibold leading-tight">{s.allIn && live ? 'All-in' : chips(cur, s.stack, { unit: false })}</p>
                        <p className="text-[0.6rem] sm:text-[0.68rem] text-muted leading-tight h-[1.1em] truncate">{s.sittingOut ? 'Sitting out' : s.leaving ? 'Leaving' : s.lastAction ? fmtLog(cur, s.lastAction) : ''}</p>
                        {acting && <div className="absolute left-1 right-1 -bottom-[3px] h-[3px] rounded bg-ink overflow-hidden"><div className={`h-full ${pct < 30 ? 'bg-blood' : 'bg-gold2'}`} style={{ width: `${pct}%`, transition: 'width .25s linear' }} /></div>}
                        {isDealer && <span className="absolute -top-2 -left-2 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-cream text-ink text-[0.6rem] sm:text-xs font-bold grid place-items-center shadow" aria-label="Dealer button">D</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {err && <div className="px-3 pb-2 max-w-xl mx-auto w-full"><Notice kind="error">{err} <button className="underline ml-2" onClick={() => setErr('')}>Dismiss</button></Notice></div>}

          {/* Action area */}
          <div className="border-t border-line bg-leather/95 px-2 sm:px-4 pt-2.5" style={{ paddingBottom: 'calc(0.65rem + env(safe-area-inset-bottom))' }}>
            {v.me && v.myEntry?.place ? (
              <div className="text-center py-1"><Link href={`/tournaments/${v.tournamentId}`} className="btn btn-gold">See tournament results</Link></div>
            ) : v.me ? (
              legal ? <ActionBar legal={legal} hand={h} cur={cur} bb={v.bb} variant={v.variant} disabled={sending} onAct={send} />
                : (
                  <div className="flex flex-wrap items-center justify-center gap-2 max-w-3xl mx-auto [&_.btn]:!py-2.5 [&_.btn]:!px-3 [&_.btn]:!text-[0.72rem] sm:[&_.btn]:!text-sm">
                    {live && v.me.inHand && !v.seats[v.me.seat].folded && (
                      <label className="flex items-center gap-2 text-sm text-cream mr-2 select-none">
                        <input type="checkbox" className="h-4 w-4 accent-[#e3b65a]" checked={preFold} onChange={(e) => setPreFold(e.target.checked)} /> Check/Fold
                      </label>
                    )}
                    {v.me.sittingOut ? <button className="btn btn-green" disabled={sending || v.me.stack === 0} onClick={() => send('back')}>I&apos;m back</button>
                      : <button className="btn btn-dark" disabled={sending} onClick={() => send('sitout')}>Sit out</button>}
                    {v.kind === 'cash' && (!live || !v.me.inHand) && <button className="btn btn-dark" disabled={sending} onClick={() => setRebuy(true)}>Add chips</button>}
                    {v.kind === 'cash' && <button className="btn btn-red" disabled={sending || v.me.leaving} onClick={() => send('leave')}>{v.me.leaving ? 'Leaving…' : 'Leave'}</button>}
                    {v.me.stack === 0 && v.kind === 'cash' && <p className="w-full text-center text-sm text-muted">You&apos;re out of chips. Add chips to keep playing.</p>}
                  </div>
                )
            ) : (
              <div className="text-center text-sm text-muted py-1.5">
                {v.kind !== 'cash' ? 'You are watching this tournament table.' : cur === 'SC' && !scEligible ? 'Sweeps Coins tables are not available in your state. You can watch.' :
                  emptySeats ? 'Pick an open seat to sit down.' : 'Table is full. You can watch, or try another table.'}
              </div>
            )}
          </div>
        </div>

        {/* Hand log */}
        <aside className={`${showLog ? 'fixed inset-x-0 bottom-0 top-[30%] z-50 rounded-t-2xl' : 'hidden'} xl:static xl:block xl:rounded-none xl:w-[300px] border-l border-line bg-leather flex flex-col`}>
          <div className="flex items-center justify-between px-4 py-3 border-b border-line">
            <h2 className="caps text-sm text-gold">Hand {h?.no ? `#${h.no}` : 'log'}</h2>
            <button className="xl:hidden btn btn-dark !py-1.5 !px-3 !text-xs" onClick={() => setShowLog(false)}>Close</button>
          </div>
          <ol className="flex-1 overflow-y-auto scrollbar-thin px-4 py-2 text-sm space-y-1 max-h-full xl:max-h-[calc(100dvh-120px)]">
            {(h?.log ?? []).slice().reverse().map((l: any, i: number) => (
              <li key={i} className={l.seat === null ? 'text-gold2/90 pt-1' : 'text-cream/90'}>
                {l.seat !== null && <b className="text-cream">{l.name} </b>}{fmtLog(cur, l.text)}
              </li>
            ))}
            {!h && <li className="text-dim">No hands yet.</li>}
          </ol>
        </aside>
      </div>

      {buyIn && <BuyInModal cur={cur} v={v} balance={balanceChips} seat={buyIn.seat} onClose={() => setBuyIn(null)} onSit={async (amt) => {
        try { await api(`/api/tables/${id}`, { body: { type: 'sit', seat: buyIn.seat, buyIn: amt } }); setBuyIn(null); await Promise.all([load(), reloadMe()]); }
        catch (e: any) { throw e; }
      }} />}
      {rebuy && v.me && <BuyInModal cur={cur} v={v} balance={balanceChips} rebuyFrom={v.me.stack} onClose={() => setRebuy(false)} onSit={async (amt) => {
        await api(`/api/tables/${id}`, { body: { type: 'rebuy', amount: amt } }); setRebuy(false); await Promise.all([load(), reloadMe()]);
      }} />}
    </div>
  );
}

function ActionBar({ legal, hand, cur, bb, variant, disabled, onAct }: { legal: any; hand: any; cur: string; bb: number; variant: string; disabled: boolean; onAct: (t: string, a?: number) => void }) {
  const min = legal.minRaiseTo, max = legal.maxRaiseTo;
  const [amt, setAmt] = useState(min);
  useEffect(() => setAmt(min), [min, hand?.no, hand?.street]);
  const potTo = (f: number) => Math.round(hand.currentBet + f * (legal.pot + legal.toCall));
  const clamp = (x: number) => Math.max(min, Math.min(max, Math.round(x)));
  const presets: [string, number][] = [['½ Pot', potTo(0.5)], ['¾ Pot', potTo(0.75)], ['Pot', potTo(1)], [variant === 'PLO' ? 'Max' : 'All-in', max]];
  const betWord = hand.currentBet === 0 ? 'Bet' : 'Raise to';
  const step = cur === 'SC' ? 1 : Math.max(1, Math.floor(bb / 10));
  return (
    <div className="max-w-3xl mx-auto space-y-2">
      {legal.canRaise && max > min && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 flex-1 min-w-0">
            {presets.map(([l, x]) => <button key={l} disabled={disabled} onClick={() => setAmt(clamp(x))} className="btn btn-dark flex-1 !px-1 !py-2 !text-[0.68rem]">{l}</button>)}
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[260px]">
            <input type="range" min={min} max={max} step={step} value={amt} onChange={(e) => setAmt(Number(e.target.value))} className="flex-1 accent-[#e3b65a] h-8" aria-label="Raise amount" />
            <input type="number" inputMode="decimal" className="input !w-[92px] !py-1.5 !px-2 text-right" aria-label="Raise amount"
              value={cur === 'SC' ? (amt / 100).toFixed(2) : amt}
              onChange={(e) => { const x = Number(e.target.value); if (!isNaN(x)) setAmt(cur === 'SC' ? Math.round(x * 100) : Math.round(x)); }}
              onBlur={() => setAmt(clamp(amt))} />
          </div>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <button className="btn btn-red !py-3.5" disabled={disabled} onClick={() => onAct('fold')}>Fold</button>
        {legal.canCheck ? <button className="btn btn-dark !py-3.5" disabled={disabled} onClick={() => onAct('check')}>Check</button>
          : <button className="btn btn-green !py-3.5" disabled={disabled} onClick={() => onAct('call')}>Call {chips(cur, legal.toCall, { unit: false })}</button>}
        {legal.canRaise ? <button className="btn btn-gold !py-3.5 !px-1" disabled={disabled} onClick={() => onAct('raise', clamp(amt))}>{clamp(amt) >= max && variant !== 'PLO' ? 'All-in' : betWord} {chips(cur, clamp(amt), { unit: false })}</button>
          : <button className="btn btn-dark !py-3.5" disabled>{betWord}</button>}
      </div>
    </div>
  );
}

function BuyInModal({ cur, v, balance, seat, rebuyFrom, onClose, onSit }: { cur: string; v: any; balance: number; seat?: number; rebuyFrom?: number; onClose: () => void; onSit: (amt: number) => Promise<void> }) {
  const tableMax = v.maxBuyIn ?? v.bb * 200;
  const min = rebuyFrom !== undefined ? Math.max(1, cur === 'SC' ? 1 : v.bb) : v.minBuyIn ?? v.bb * 40;
  const max = Math.min(balance, rebuyFrom !== undefined ? tableMax - rebuyFrom : tableMax);
  const [amt, setAmt] = useState(Math.max(min, Math.min(max, rebuyFrom !== undefined ? tableMax - rebuyFrom : v.bb * 100)));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const short = max < min;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-end sm:place-items-center bg-black/70 p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="buyin-title" onClick={onClose}>
      <div className="panel gold-frame w-full sm:max-w-md !rounded-b-none sm:!rounded-2xl p-5 bg-leather" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}>
        <h2 id="buyin-title" className="gold-script text-4xl">{rebuyFrom !== undefined ? 'Add chips' : 'Buy in'}</h2>
        <p className="text-sm text-muted mt-1">{v.name} · {rebuyFrom !== undefined ? `You have ${chips(cur, rebuyFrom)} on the table.` : `Seat ${(seat ?? 0) + 1}.`} Balance: {chips(cur, balance)}</p>
        {short ? (
          <div className="mt-4 space-y-3"><Notice kind="error">You need at least {chips(cur, min)} to sit here.</Notice>
            {cur === 'GC' && <Link href="/wallet" className="btn btn-gold w-full">Get a free Gold Coin refill</Link>}</div>
        ) : (
          <>
            <p className="mt-5 text-center text-3xl font-semibold text-gold2">{chips(cur, amt)}</p>
            <input type="range" className="w-full mt-3 accent-[#e3b65a] h-8" min={min} max={max} step={cur === 'SC' ? 1 : Math.max(1, v.bb / 2)} value={amt} onChange={(e) => setAmt(Number(e.target.value))} aria-label="Buy-in amount" />
            <div className="flex justify-between text-xs text-dim"><span>Min {chips(cur, min)}</span><span>Max {chips(cur, max)}</span></div>
          </>
        )}
        {err && <div className="mt-3"><Notice kind="error">{err}</Notice></div>}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button className="btn btn-dark" onClick={onClose}>Cancel</button>
          <button className="btn btn-gold" disabled={busy || short} onClick={async () => { setBusy(true); setErr(''); try { await onSit(amt); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>
            {busy ? 'One moment…' : rebuyFrom !== undefined ? 'Add chips' : 'Sit down'}</button>
        </div>
      </div>
    </div>
  );
}
