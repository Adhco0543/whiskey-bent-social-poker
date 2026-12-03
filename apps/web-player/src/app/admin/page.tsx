'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, gc, sc, when } from '@/components/client';
import { useMe } from '@/components/MeProvider';
import { Notice, PageTitle, Shell } from '@/components/Shell';

const SECTIONS = [['overview', 'Overview'], ['users', 'Players'], ['tables', 'Tables'], ['tournaments', 'Tournaments'], ['compliance', 'States'], ['settings', 'Settings'], ['hands', 'Hands'], ['audit', 'Audit log']] as const;
type Section = typeof SECTIONS[number][0];

export default function Admin() { return <Shell wide><Inner /></Shell>; }

function Inner() {
  const { me } = useMe();
  const [sec, setSec] = useState<Section>('overview');
  const [d, setD] = useState<any>(null);
  const [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null);
  const [query, setQuery] = useState('');
  const load = useCallback(async (s: Section = sec, qq = query) => {
    try { setD(await api(`/api/admin?section=${s === 'settings' ? 'compliance' : s}${s === 'users' ? `&q=${encodeURIComponent(qq)}` : ''}`)); }
    catch (e: any) { setMsg({ k: 'error', t: e.message }); }
  }, [sec, query]);
  useEffect(() => { if (me?.role === 'admin') load(sec); }, [sec, me]); // eslint-disable-line
  const act = async (body: any, okText = 'Saved.') => {
    setMsg(null);
    try { await api('/api/admin', { body }); setMsg({ k: 'ok', t: okText }); await load(); return true; } catch (e: any) { setMsg({ k: 'error', t: e.message }); return false; }
  };
  if (me?.role !== 'admin') return <Notice kind="error">This area is for administrators only.</Notice>;

  return (
    <>
      <PageTitle title="Back Office" sub="Run the saloon: players, tables, tournaments and compliance." />
      <div className="flex gap-1 overflow-x-auto scrollbar-thin rounded-xl bg-leather border border-line p-1 mb-5">
        {SECTIONS.map(([k, l]) => <button key={k} onClick={() => { if (k !== sec) { setD(null); setSec(k); } setMsg(null); }} className={`caps whitespace-nowrap text-xs sm:text-sm px-3 sm:px-4 py-2.5 rounded-lg ${sec === k ? 'bg-panel2 text-gold2' : 'text-muted hover:text-cream'}`}>{l}</button>)}
      </div>
      {msg && <div className="mb-4"><Notice kind={msg.k}>{msg.t}</Notice></div>}
      {!d ? <div className="h-64 rounded-2xl bg-panel animate-pulse" /> : (
        <>
          {sec === 'overview' && <Overview d={d} />}
          {sec === 'users' && <Users d={d} act={act} query={query} setQuery={setQuery} search={() => load('users', query)} />}
          {sec === 'tables' && <Tables d={d} act={act} />}
          {sec === 'tournaments' && <Tournaments d={d} act={act} />}
          {sec === 'compliance' && <Compliance d={d} act={act} />}
          {sec === 'settings' && <Settings d={d} act={act} />}
          {sec === 'hands' && <Hands d={d} />}
          {sec === 'audit' && <Audit d={d} />}
        </>
      )}
    </>
  );
}

const Stat = ({ k, v }: { k: string; v: any }) => <div className="panel p-4"><p className="caps text-[0.7rem] text-dim">{k}</p><p className="text-2xl font-semibold text-gold2 mt-1">{v}</p></div>;

function Overview({ d }: { d: any }) {
  const t = Object.fromEntries(d.tables.map((x: any) => [x.kind, x.n]));
  const tr = Object.fromEntries(d.tournaments.map((x: any) => [x.status, x.n]));
  return (
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
      <Stat k="Players" v={d.users.total.toLocaleString()} /><Stat k="New today" v={d.users.new_today} /><Stat k="Active today" v={d.users.active_today} /><Stat k="Seated right now" v={d.seatedPeople} />
      <Stat k="Hands dealt" v={d.hands.total.toLocaleString()} /><Stat k="Hands today" v={d.hands.today.toLocaleString()} />
      <Stat k="Open cash tables" v={t.cash ?? 0} /><Stat k="Tournaments running" v={tr.running ?? 0} />
      <Stat k="GC in circulation" v={Number(d.users.gc).toLocaleString()} /><Stat k="SC in circulation" v={Number(d.users.sc).toFixed(2)} />
    </div>
  );
}

function Users({ d, act, query, setQuery, search }: any) {
  const [sel, setSel] = useState<any>(null);
  const [adj, setAdj] = useState({ amount: '', currency: 'GC', reason: '' });
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="panel overflow-hidden">
        <form className="flex gap-2 p-3 border-b border-line" onSubmit={(e) => { e.preventDefault(); search(); }}>
          <input className="input" placeholder="Search email or table name" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search players" />
          <button className="btn btn-dark">Search</button>
        </form>
        <div className="overflow-x-auto"><table className="w-full text-sm min-w-[640px]">
          <thead><tr className="text-left caps text-xs text-dim"><th className="px-4 py-2">Player</th><th>State</th><th className="text-right">GC</th><th className="text-right">SC</th><th className="px-4">Status</th></tr></thead>
          <tbody>{d.users.map((u: any) => (
            <tr key={u.id} onClick={() => setSel(u)} className={`border-t border-line/60 cursor-pointer hover:bg-panel2/60 ${sel?.id === u.id ? 'bg-panel2' : ''}`}>
              <td className="px-4 py-2"><p>{u.username} {u.role === 'admin' && <span className="caps text-[0.6rem] text-gold">Admin</span>}</p><p className="text-xs text-dim">{u.email}</p></td>
              <td>{u.state}</td><td className="text-right">{Number(u.gc_balance).toLocaleString()}</td><td className="text-right">{Number(u.sc_balance).toFixed(2)}</td>
              <td className="px-4 text-xs">{u.banned ? <span className="text-[#e9a090]">Banned</span> : u.self_excluded_until && new Date(u.self_excluded_until) > new Date() ? <span className="text-ember">On a break</span> : <span className="text-sage">Active</span>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>
      <div className="panel p-5 h-fit">
        {!sel ? <p className="text-muted text-sm">Select a player to manage their account.</p> : (
          <div className="space-y-4">
            <div><p className="caps text-gold2">{sel.username}</p><p className="text-sm text-muted break-all">{sel.email}</p>
              <p className="text-xs text-dim mt-1">Joined {when(sel.created_at)} · Last seen {sel.last_login_at ? when(sel.last_login_at) : 'never'}</p>
              <p className="text-sm mt-2">{gc(sel.gc_balance)} · {sc(sel.sc_balance)}</p></div>
            <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (await act({ action: 'adjust_balance', userId: sel.id, amount: Number(adj.amount), currency: adj.currency, reason: adj.reason }, 'Balance adjusted.')) setAdj({ amount: '', currency: adj.currency, reason: '' }); }}>
              <p className="label">Adjust balance</p>
              <div className="flex gap-2"><input className="input" type="number" step="any" placeholder="e.g. 5000 or -200" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} aria-label="Amount" required />
                <select className="input !w-24" value={adj.currency} onChange={(e) => setAdj({ ...adj, currency: e.target.value })} aria-label="Currency"><option>GC</option><option>SC</option></select></div>
              <input className="input" placeholder="Reason (required, saved to audit log)" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} required aria-label="Reason" />
              <button className="btn btn-gold w-full">Apply adjustment</button>
            </form>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-red" onClick={() => act({ action: 'set_banned', userId: sel.id, banned: !sel.banned }, sel.banned ? 'Player unbanned.' : 'Player banned.').then(() => setSel({ ...sel, banned: !sel.banned }))}>{sel.banned ? 'Unban' : 'Ban'}</button>
              <button className="btn btn-dark" onClick={() => act({ action: 'set_role', userId: sel.id, role: sel.role === 'admin' ? 'player' : 'admin' }, 'Role updated.').then(() => setSel({ ...sel, role: sel.role === 'admin' ? 'player' : 'admin' }))}>{sel.role === 'admin' ? 'Remove admin' : 'Make admin'}</button>
              {sel.self_excluded_until && <button className="btn btn-dark col-span-2" onClick={() => act({ action: 'clear_exclusion', userId: sel.id }, 'Break cleared.')}>Clear self-exclusion</button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Tables({ d, act }: any) {
  const blank = { name: '', variant: 'NLH', currency: 'GC', maxSeats: 6, sb: 25, bb: 50, minBuyIn: '', maxBuyIn: '', bots: 3, description: '' };
  const [f, setF] = useState<any>(blank);
  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="panel overflow-x-auto"><table className="w-full text-sm min-w-[620px]">
        <thead><tr className="text-left caps text-xs text-dim"><th className="px-4 py-2">Table</th><th>Game</th><th>Blinds</th><th>Seated</th><th>Bots</th><th className="px-4"></th></tr></thead>
        <tbody>{d.tables.map((t: any) => (
          <tr key={t.id} className="border-t border-line/60">
            <td className="px-4 py-2"><Link href={`/table/${t.id}`} className="underline">{t.name}</Link> <span className={`text-xs ${t.status === 'open' ? 'text-sage' : 'text-dim'}`}>{t.status}</span></td>
            <td>{t.variant} · {t.currency}</td><td>{t.sb}/{t.bb}</td><td>{t.players}/{t.seats}</td><td>{t.config.bots ?? 0}</td>
            <td className="px-4 text-right"><button className="btn btn-dark !py-1.5 !px-3 !text-xs" onClick={() => act({ action: 'close_table', tableId: t.id, reopen: t.status !== 'open' }, t.status === 'open' ? 'Table closed.' : 'Table reopened.')}>{t.status === 'open' ? 'Close' : 'Reopen'}</button></td>
          </tr>
        ))}</tbody>
      </table>
      <p className="px-4 py-3 text-xs text-dim">For Sweeps Coins tables, blinds and buy-ins are in hundredths of a coin (50 = 0.50 SC). Computer players are never seated at Sweeps tables.</p></div>
      <form className="panel p-5 space-y-3 h-fit" onSubmit={async (e) => { e.preventDefault(); if (await act({ action: 'create_table', table: { ...f, bots: f.currency === 'SC' ? 0 : f.bots } }, 'Table created.')) setF(blank); }}>
        <p className="caps text-gold">New cash table</p>
        <input className="input" placeholder="Table name" value={f.name} onChange={(e) => set('name', e.target.value)} required aria-label="Table name" />
        <div className="grid grid-cols-3 gap-2">
          <select className="input" value={f.variant} onChange={(e) => set('variant', e.target.value)} aria-label="Game"><option value="NLH">NLH</option><option value="PLO">PLO</option></select>
          <select className="input" value={f.currency} onChange={(e) => set('currency', e.target.value)} aria-label="Currency"><option>GC</option><option>SC</option></select>
          <select className="input" value={f.maxSeats} onChange={(e) => set('maxSeats', Number(e.target.value))} aria-label="Seats"><option value={2}>2-max</option><option value={6}>6-max</option><option value={9}>9-max</option></select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label><span className="label">Small blind</span><input className="input" type="number" value={f.sb} onChange={(e) => set('sb', e.target.value)} /></label>
          <label><span className="label">Big blind</span><input className="input" type="number" value={f.bb} onChange={(e) => set('bb', e.target.value)} /></label>
          <label><span className="label">Min buy-in</span><input className="input" type="number" placeholder="40 BB" value={f.minBuyIn} onChange={(e) => set('minBuyIn', e.target.value)} /></label>
          <label><span className="label">Max buy-in</span><input className="input" type="number" placeholder="200 BB" value={f.maxBuyIn} onChange={(e) => set('maxBuyIn', e.target.value)} /></label>
        </div>
        {f.currency === 'GC' && <label><span className="label">Computer players to keep seated</span><input className="input" type="number" min={0} max={f.maxSeats - 1} value={f.bots} onChange={(e) => set('bots', e.target.value)} /></label>}
        <input className="input" placeholder="Short description (optional)" value={f.description} onChange={(e) => set('description', e.target.value)} aria-label="Description" />
        <button className="btn btn-gold w-full">Create table</button>
      </form>
    </div>
  );
}

function Tournaments({ d, act }: any) {
  const soon = new Date(Date.now() + 30 * 60000); soon.setSeconds(0, 0);
  const local = (x: Date) => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const blank = { name: '', variant: 'NLH', buyIn: 1000, startingStack: 3000, seatsPerTable: 6, maxPlayers: 60, botFill: 12, levelMinutes: 5, guarantee: 0, lateRegLevels: 3, startAt: local(soon) };
  const [f, setF] = useState<any>(blank);
  const [tpl, setTpl] = useState<any>(null);
  const [sched, setSched] = useState(JSON.stringify(d.schedule, null, 2));
  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));
  const num = (k: string, label: string) => <label key={k}><span className="label">{label}</span><input className="input" type="number" value={f[k]} onChange={(e) => set(k, e.target.value)} /></label>;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="panel overflow-x-auto"><table className="w-full text-sm min-w-[680px]">
          <thead><tr className="text-left caps text-xs text-dim"><th className="px-4 py-2">Tournament</th><th>Status</th><th>Start</th><th>Entrants</th><th className="text-right">Prize</th><th className="px-4"></th></tr></thead>
          <tbody>{d.tournaments.map((t: any) => (
            <tr key={t.id} className="border-t border-line/60">
              <td className="px-4 py-2"><Link href={`/tournaments/${t.id}`} className="underline">{t.name}</Link><span className="text-xs text-dim"> {t.kind.toUpperCase()} · {t.variant}</span></td>
              <td className="text-xs">{t.status}</td><td className="text-xs whitespace-nowrap">{t.start_at ? when(t.start_at) : '–'}</td><td>{t.entrants} <span className="text-dim text-xs">({t.humans} people)</span></td>
              <td className="text-right">{Number(t.prize_pool).toLocaleString()}</td>
              <td className="px-4 text-right whitespace-nowrap">{t.status === 'registering' && t.humans > 0 && <button className="btn btn-green !py-1.5 !px-3 !text-xs mr-1" onClick={() => act({ action: 'start_tournament', tournamentId: t.id }, 'Tournament started.')}>Start now</button>}{['registering', 'running'].includes(t.status) && <button className="btn btn-red !py-1.5 !px-3 !text-xs" onClick={() => { if (window.confirm(`Cancel ${t.name}? Buy-ins are refunded.`)) act({ action: 'cancel_tournament', tournamentId: t.id }, 'Tournament cancelled and buy-ins refunded.'); }}>Cancel</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <form className="panel p-5 space-y-3 h-fit" onSubmit={async (e) => { e.preventDefault(); if (await act({ action: 'create_tournament', tournament: { ...f, startAt: new Date(f.startAt).toISOString() } }, 'Tournament scheduled.')) setF(blank); }}>
          <p className="caps text-gold">Schedule a tournament</p>
          <input className="input" placeholder="Tournament name" value={f.name} onChange={(e) => set('name', e.target.value)} required aria-label="Tournament name" />
          <div className="grid grid-cols-2 gap-2">
            <select className="input" value={f.variant} onChange={(e) => set('variant', e.target.value)} aria-label="Game"><option value="NLH">NLH</option><option value="PLO">PLO</option></select>
            <select className="input" value={f.seatsPerTable} onChange={(e) => set('seatsPerTable', Number(e.target.value))} aria-label="Seats per table"><option value={6}>6 per table</option><option value={9}>9 per table</option></select>
            {num('buyIn', 'Buy-in (GC)')}{num('startingStack', 'Starting chips')}{num('maxPlayers', 'Max players')}{num('botFill', 'Bots to add')}{num('levelMinutes', 'Level minutes')}{num('lateRegLevels', 'Late reg levels')}{num('guarantee', 'Guarantee (GC)')}
          </div>
          <label><span className="label">Start time</span><input className="input" type="datetime-local" value={f.startAt} onChange={(e) => set('startAt', e.target.value)} required /></label>
          <button className="btn btn-gold w-full">Schedule</button>
        </form>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="panel p-5">
          <p className="caps text-gold mb-3">Sit &amp; Go templates</p>
          <div className="space-y-2">{d.templates.map((t: any) => (
            <button key={t.id} onClick={() => setTpl({ id: t.id, name: t.name, variant: t.variant, seats: t.seats, buyIn: Number(t.buy_in), startingStack: t.starting_stack, levelMinutes: Number(t.level_minutes), botFillSeconds: t.bot_fill_seconds, active: t.active })}
              className="w-full text-left rounded-lg border border-line px-3 py-2 hover:border-gold text-sm flex justify-between"><span>{t.name} <span className="text-dim">{t.variant} {t.seats}-max</span></span><span className={t.active ? 'text-sage' : 'text-dim'}>{t.active ? `${Number(t.buy_in).toLocaleString()} GC` : 'Hidden'}</span></button>
          ))}</div>
          <button className="btn btn-dark mt-3" onClick={() => setTpl({ name: '', variant: 'NLH', seats: 6, buyIn: 500, startingStack: 1500, levelMinutes: 3, botFillSeconds: 45, active: true })}>New template</button>
          {tpl && (
            <form className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4" onSubmit={async (e) => { e.preventDefault(); if (await act({ action: 'save_template', template: tpl }, 'Template saved.')) setTpl(null); }}>
              <input className="input col-span-2" placeholder="Name" value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} required aria-label="Template name" />
              <select className="input" value={tpl.variant} onChange={(e) => setTpl({ ...tpl, variant: e.target.value })} aria-label="Game"><option value="NLH">NLH</option><option value="PLO">PLO</option></select>
              <select className="input" value={tpl.seats} onChange={(e) => setTpl({ ...tpl, seats: Number(e.target.value) })} aria-label="Seats"><option value={2}>Heads-up</option><option value={6}>6-max</option><option value={9}>9-max</option></select>
              {([['buyIn', 'Buy-in'], ['startingStack', 'Starting chips'], ['levelMinutes', 'Level minutes'], ['botFillSeconds', 'Bot fill (sec)']] as const).map(([k, l]) => (
                <label key={k}><span className="label">{l}</span><input className="input" type="number" step="any" value={tpl[k]} onChange={(e) => setTpl({ ...tpl, [k]: Number(e.target.value) })} /></label>
              ))}
              <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#e3b65a]" checked={tpl.active} onChange={(e) => setTpl({ ...tpl, active: e.target.checked })} /> Show in lobby</label>
              <button className="btn btn-gold">Save</button><button type="button" className="btn btn-dark" onClick={() => setTpl(null)}>Cancel</button>
            </form>
          )}
        </div>
        <div className="panel p-5">
          <p className="caps text-gold mb-1">Recurring schedule</p>
          <p className="text-xs text-dim mb-3">Each entry runs every <code>everyHours</code> hours on the hour (UTC). Edit carefully; invalid JSON won&apos;t save.</p>
          <textarea className="input font-mono text-xs h-72" value={sched} onChange={(e) => setSched(e.target.value)} aria-label="Recurring schedule JSON" />
          <button className="btn btn-gold mt-3" onClick={() => { try { act({ action: 'save_settings', settings: { mttSchedule: JSON.parse(sched) } }, 'Schedule saved.'); } catch { alert('That JSON is not valid.'); } }}>Save schedule</button>
        </div>
      </div>
    </div>
  );
}

function Compliance({ d, act }: any) {
  const [edit, setEdit] = useState<any>(null);
  return (
    <div className="space-y-4">
      <Notice>Sweeps Coins rules vary by state and change often. These switches are a tool, not legal advice. Have a gaming attorney review the list before enabling Sweeps Coins play or redemptions anywhere.</Notice>
      <div className="panel overflow-x-auto"><table className="w-full text-sm min-w-[620px]">
        <thead><tr className="text-left caps text-xs text-dim"><th className="px-4 py-2">State</th><th>Sign-ups</th><th>Sweeps Coins</th><th>Min age</th><th>Note</th><th className="px-4"></th></tr></thead>
        <tbody>{d.states.map((s: any) => edit?.state === s.state ? (
          <tr key={s.state} className="border-t border-line/60 bg-panel2">
            <td className="px-4 py-2">{s.name}</td>
            <td><input type="checkbox" className="accent-[#e3b65a]" checked={edit.allowed} onChange={(e) => setEdit({ ...edit, allowed: e.target.checked })} aria-label="Sign-ups allowed" /></td>
            <td><input type="checkbox" className="accent-[#e3b65a]" checked={edit.scAllowed} onChange={(e) => setEdit({ ...edit, scAllowed: e.target.checked })} aria-label="Sweeps allowed" /></td>
            <td><input className="input !w-16 !py-1" type="number" min={18} value={edit.minAge} onChange={(e) => setEdit({ ...edit, minAge: e.target.value })} aria-label="Minimum age" /></td>
            <td><input className="input !py-1" value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} aria-label="Note" /></td>
            <td className="px-4 text-right whitespace-nowrap"><button className="btn btn-gold !py-1.5 !px-3 !text-xs" onClick={async () => { if (await act({ action: 'set_state', ...edit }, `${s.name} updated.`)) setEdit(null); }}>Save</button> <button className="btn btn-dark !py-1.5 !px-3 !text-xs" onClick={() => setEdit(null)}>×</button></td>
          </tr>
        ) : (
          <tr key={s.state} className="border-t border-line/60">
            <td className="px-4 py-2">{s.name}</td><td className={s.allowed ? 'text-sage' : 'text-[#e9a090]'}>{s.allowed ? 'Open' : 'Blocked'}</td>
            <td className={s.sc_allowed ? 'text-sage' : 'text-[#e9a090]'}>{s.sc_allowed ? 'Allowed' : 'Off'}</td><td>{s.min_age}</td><td className="text-xs text-muted max-w-[260px] truncate">{s.note}</td>
            <td className="px-4 text-right"><button className="btn btn-dark !py-1.5 !px-3 !text-xs" onClick={() => setEdit({ state: s.state, allowed: s.allowed, scAllowed: s.sc_allowed, minAge: s.min_age, note: s.note })}>Edit</button></td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}

function Settings({ d, act }: any) {
  const s = d.settings;
  const [f, setF] = useState({ signupGc: s.signupBonus.gc, signupSc: s.signupBonus.sc, rThreshold: s.refill.threshold, rAmount: s.refill.amount, rHours: s.refill.hours, dBase: s.dailyGc.base, dPer: s.dailyGc.perDay, scEnabled: s.scEnabled });
  const field = (k: keyof typeof f, l: string) => <label key={k}><span className="label">{l}</span><input className="input" type="number" step="any" value={f[k] as any} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return (
    <form className="panel p-5 max-w-2xl space-y-5" onSubmit={(e) => { e.preventDefault(); act({ action: 'save_settings', settings: { signupBonus: { gc: f.signupGc, sc: f.signupSc }, refill: { threshold: f.rThreshold, amount: f.rAmount, hours: f.rHours }, dailyGc: { base: f.dBase, perDay: f.dPer }, scEnabled: f.scEnabled } }, 'Settings saved.'); }}>
      <div><p className="caps text-gold mb-2">Welcome bonus</p><div className="grid grid-cols-2 gap-3">{field('signupGc', 'Gold Coins')}{field('signupSc', 'Sweeps Coins')}</div></div>
      <div><p className="caps text-gold mb-2">Free refill</p><div className="grid grid-cols-3 gap-3">{field('rThreshold', 'When under')}{field('rAmount', 'Top up to')}{field('rHours', 'Every (hours)')}</div></div>
      <div><p className="caps text-gold mb-2">Daily Gold Coins</p><div className="grid grid-cols-2 gap-3">{field('dBase', 'Day 1')}{field('dPer', 'Extra per day')}</div></div>
      <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-[#e3b65a]" checked={f.scEnabled} onChange={(e) => setF({ ...f, scEnabled: e.target.checked })} /> Sweeps Coins play enabled (master switch)</label>
      <Notice>Sweeps Coins redemptions are disabled in code and can&apos;t be turned on here. That requires legal review and official sweepstakes rules first.</Notice>
      <button className="btn btn-gold">Save settings</button>
    </form>
  );
}

function Hands({ d }: any) {
  return (
    <div className="panel overflow-x-auto"><table className="w-full text-sm min-w-[560px]">
      <thead><tr className="text-left caps text-xs text-dim"><th className="px-4 py-2">Hand</th><th>Table</th><th>Game</th><th>Players</th><th>When</th></tr></thead>
      <tbody>{d.hands.map((h: any) => (
        <tr key={h.id} className="border-t border-line/60"><td className="px-4 py-2"><Link className="underline" href={`/history/${h.id}`}>#{h.hand_no}</Link></td><td>{h.table_name}</td><td>{h.variant} · {h.kind}</td><td>{h.players}</td><td className="text-xs text-muted">{when(h.created_at)}</td></tr>
      ))}</tbody>
    </table></div>
  );
}

function Audit({ d }: any) {
  return (
    <div className="panel overflow-x-auto"><table className="w-full text-sm min-w-[640px]">
      <thead><tr className="text-left caps text-xs text-dim"><th className="px-4 py-2">When</th><th>Who</th><th>Action</th><th>Target</th><th className="px-4">Details</th></tr></thead>
      <tbody>{d.audit.map((a: any) => (
        <tr key={a.id} className="border-t border-line/60 align-top"><td className="px-4 py-2 text-xs whitespace-nowrap text-muted">{when(a.at)}</td><td>{a.actor ?? 'system'}</td><td>{a.action}</td><td className="text-xs text-muted max-w-[140px] truncate">{a.target}</td>
          <td className="px-4 text-xs text-muted font-mono max-w-[320px] truncate">{a.details ? JSON.stringify(a.details) : ''}</td></tr>
      ))}</tbody>
    </table></div>
  );
}
