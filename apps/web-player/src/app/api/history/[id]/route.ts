import { requireUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { handler, HttpError, ok } from '@/lib/http';
export const dynamic = 'force-dynamic';
export const GET = handler(async (_req: Request, { params }: { params: { id: string } }) => {
  const u = await requireUser();
  const h = await one(`select h.* from hands h where h.id = $1 and (exists (select 1 from hand_players where hand_id = h.id and user_id = $2) or $3)`, [params.id, u.id, u.role === 'admin']);
  if (!h) throw new HttpError(404, 'Hand not found');
  const r = h.record;
  r.players = r.players.map((p: any) => ({ ...p, cards: p.playerId === u.id || p.shown || u.role === 'admin' ? p.cards : null, isMe: p.playerId === u.id, playerId: undefined }));
  return ok({ id: h.id, createdAt: h.created_at, record: r });
});
