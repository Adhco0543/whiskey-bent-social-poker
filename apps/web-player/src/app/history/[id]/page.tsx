'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, chips, variantName, when } from '@/components/client';
import { PlayingCard } from '@/components/Cards';
import { BotBadge, Notice, PageTitle, Shell } from '@/components/Shell';

export default function HandDetail() { return <Shell><Inner /></Shell>; }
function Inner() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api(`/api/history/${id}`).then(setD).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <Notice kind="error">{err}</Notice>;
  if (!d) return <div className="h-64 rounded-2xl bg-panel animate-pulse" />;
  const r = d.record; const cur = r.currency;
  return (
    <>
      <PageTitle title={`Hand #${r.handNo}`} sub={`${r.tableName} · ${variantName(r.variant)} · ${chips(cur, r.sb, { unit: false })}/${chips(cur, r.bb, { unit: cur !== 'T' })} · ${when(d.createdAt)}`} right={<Link href="/history" className="btn btn-dark">← All hands</Link>} />
      <div className="panel p-5 mb-4">
        <p className="caps text-xs text-dim mb-2">Board</p>
        <div className="flex gap-1.5 min-h-[62px]">{r.board.length ? r.board.map((c: string, i: number) => <PlayingCard key={i} card={c} size="md" animate={false} />) : <span className="text-muted">No flop dealt.</span>}</div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-dim caps text-xs"><th className="px-4 py-2.5">Player</th><th>Cards</th><th className="text-right px-4">Result</th></tr></thead>
            <tbody>{r.players.map((p: any) => (
              <tr key={p.seat} className={`border-t border-line/60 ${p.isMe ? 'text-gold2' : ''}`}>
                <td className="px-4 py-2">{p.name}{p.isBot && <BotBadge />}{r.dealer === p.seat && <span className="ml-1 text-xs text-dim">(D)</span>}</td>
                <td><div className="flex -space-x-1.5">{p.cards ? p.cards.map((c: string, i: number) => <PlayingCard key={i} card={c} size="xs" animate={false} />) : <span className="text-dim">Mucked</span>}</div></td>
                <td className={`text-right px-4 font-semibold ${p.net > 0 ? 'text-sage' : p.net < 0 ? 'text-[#e9a090]' : 'text-muted'}`}>{p.net > 0 ? '+' : ''}{chips(cur, p.net, { unit: false })}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="panel p-4">
          <p className="caps text-xs text-dim mb-2">Action</p>
          <ol className="text-sm space-y-1">{r.log.map((l: any, i: number) => <li key={i} className={l.seat === null ? 'text-gold2 pt-1.5' : ''}>{l.seat !== null && <b>{l.name} </b>}{l.text}</li>)}</ol>
        </div>
      </div>
    </>
  );
}
