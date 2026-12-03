import { currentUser, requirePlayer } from '@/lib/auth';
import { one } from '@/lib/db';
import { body, handler, HttpError, ok } from '@/lib/http';
import { getTableRow, playerCommand, refreshCashTable, sitDown, viewFor } from '@/lib/tables';
import { tickTournament } from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

export const GET = handler(async (_req: Request, { params }: { params: { id: string } }) => {
  const u = await currentUser();
  let row = await getTableRow(params.id);
  if (!row) throw new HttpError(404, 'Table not found');
  if (row.status === 'open') {
    if (row.tournament_id) await tickTournament(row.tournament_id);
    else await refreshCashTable(row.id);
    row = (await getTableRow(params.id))!;
  }
  let extra: any = {};
  if (row.tournament_id && u) {
    const e = await one(`select e.table_id, e.place, e.prize, t.status, t.name from tournament_entries e join tournaments t on t.id = e.tournament_id
       where e.tournament_id = $1 and e.user_id = $2`, [row.tournament_id, u.id]);
    if (e) extra = { myEntry: { tableId: e.table_id, place: e.place, prize: Number(e.prize), tournamentStatus: e.status } };
    const t = await one(`select status, name, (select count(*)::int from tournament_entries where tournament_id = $1 and place is null) as remaining,
       (select count(*)::int from tournament_entries where tournament_id = $1) as entrants from tournaments where id = $1`, [row.tournament_id]);
    extra.tournament = t;
  }
  return ok(viewFor(row, u?.id ?? null, extra));
});

export const POST = handler(async (req: Request, { params }: { params: { id: string } }) => {
  const u = await requirePlayer();
  const b = await body(req);
  if (b.type === 'sit') return ok(await sitDown(params.id, u, Number(b.seat), Number(b.buyIn)));
  return ok(await playerCommand(params.id, u.id, { type: String(b.type), amount: b.amount === undefined ? undefined : Number(b.amount) }));
});
