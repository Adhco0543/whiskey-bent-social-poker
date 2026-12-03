'use client';
import { useEffect, useState } from 'react';
import { api, gc } from '@/components/client';
import { PageTitle, Shell } from '@/components/Shell';

export default function Leaderboard() { return <Shell><Inner /></Shell>; }
function Inner() {
  const [d, setD] = useState<any>(null);
  useEffect(() => { api('/api/leaderboard').then(setD); }, []);
  const Board = ({ title, rows, val, sub }: { title: string; rows: any[]; val: (r: any) => string; sub: (r: any) => string }) => (
    <section className="panel overflow-hidden">
      <h2 className="caps text-gold px-5 pt-4 pb-2">{title}</h2>
      <ol className="divide-y divide-line/60">
        {rows.length === 0 && <li className="px-5 py-4 text-dim text-sm">No results yet. This could be you.</li>}
        {rows.map((r, i) => (
          <li key={r.username} className="flex items-center gap-3 px-5 py-2.5">
            <span className={`w-7 text-center caps font-bold ${i < 3 ? 'text-gold2' : 'text-dim'}`}>{i + 1}</span>
            <span className="flex-1 truncate">{r.username}</span>
            <span className="text-right"><span className="font-semibold text-gold2">{val(r)}</span><span className="block text-xs text-dim">{sub(r)}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
  return (
    <>
      <PageTitle title="Leaderboard" sub="The sharpest shooters at Whiskey Bent. Computer players are not ranked." />
      {!d ? <div className="h-64 rounded-2xl bg-panel animate-pulse" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Board title="Top winners · last 7 days" rows={d.winners.filter((r: any) => Number(r.net) > 0)} val={(r) => `+${gc(r.net)}`} sub={(r) => `${r.hands} hands`} />
          <Board title="Tournament earnings · all time" rows={d.tourneys} val={(r) => gc(r.winnings)} sub={(r) => `${r.wins} wins · ${r.cashes} cashes`} />
        </div>
      )}
    </>
  );
}
