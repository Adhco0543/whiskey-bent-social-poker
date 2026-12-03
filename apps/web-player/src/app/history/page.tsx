'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, chips, when } from '@/components/client';
import { PlayingCard } from '@/components/Cards';
import { PageTitle, Shell } from '@/components/Shell';

export default function History() { return <Shell><Inner /></Shell>; }
function Inner() {
  const [d, setD] = useState<any>(null);
  const [more, setMore] = useState(true);
  useEffect(() => { api('/api/history').then((r) => { setD(r); setMore(r.hands.length === 50); }); }, []);
  const loadMore = async () => {
    const last = d.hands[d.hands.length - 1]; const r = await api(`/api/history?before=${last.id}`);
    setD({ ...d, hands: [...d.hands, ...r.hands] }); setMore(r.hands.length === 50);
  };
  return (
    <>
      <PageTitle title="Hand History" sub="Every hand you've played, with the full action replay." />
      {d?.stats?.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 mb-5">
          {d.stats.map((s: any) => (
            <div key={s.currency} className="panel p-4 flex justify-between">
              <div><p className="caps text-xs text-dim">{s.currency === 'SC' ? 'Sweeps' : s.currency === 'GC' ? 'Gold Coin' : 'Tournament'} hands</p><p className="text-2xl font-semibold">{s.hands.toLocaleString()}</p></div>
              <div className="text-right"><p className="caps text-xs text-dim">Won {Math.round((s.won / s.hands) * 100)}%</p><p className={`text-2xl font-semibold ${Number(s.net) >= 0 ? 'text-sage' : 'text-[#e9a090]'}`}>{Number(s.net) >= 0 ? '+' : ''}{chips(s.currency, Number(s.net), { unit: s.currency !== 'T' })}</p></div>
            </div>
          ))}
        </div>
      )}
      <div className="panel divide-y divide-line/60">
        {!d ? <p className="p-6 text-dim">Loading…</p> : d.hands.length === 0 ? <p className="p-6 text-muted">No hands yet. <Link href="/lobby" className="underline">Find a table</Link>.</p> :
          d.hands.map((h: any) => (
            <Link key={h.id} href={`/history/${h.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-panel2/60">
              <div className="flex -space-x-2 shrink-0">{(h.my_cards ?? []).map((c: string, i: number) => <PlayingCard key={i} card={c} size="xs" animate={false} />)}</div>
              <div className="min-w-0 flex-1">
                <p className="truncate">{h.table_name} <span className="text-dim">#{h.hand_no}</span></p>
                <p className="text-xs text-muted">{when(h.created_at)} · {h.variant}{h.kind !== 'cash' ? ' · Tournament' : ''}</p>
              </div>
              <p className={`font-semibold whitespace-nowrap ${Number(h.net) > 0 ? 'text-sage' : Number(h.net) < 0 ? 'text-[#e9a090]' : 'text-muted'}`}>{Number(h.net) > 0 ? '+' : ''}{chips(h.currency, Number(h.net), { unit: h.currency !== 'T' })}</p>
            </Link>
          ))}
      </div>
      {d && more && d.hands.length > 0 && <div className="text-center mt-4"><button className="btn btn-dark" onClick={loadMore}>Load more</button></div>}
    </>
  );
}
