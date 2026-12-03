import { currentUser, requirePlayer } from '@/lib/auth';
import { body, handler, HttpError, ok } from '@/lib/http';
import { fillAndStart, register, tickTournament, tournamentView, unregister, maintain } from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

export const GET = handler(async (_req: Request, { params }: { params: { id: string } }) => {
  const u = await currentUser();
  try { await maintain(); } catch {}
  await tickTournament(params.id).catch(() => {});
  return ok(await tournamentView(params.id, u?.id ?? null));
});

export const POST = handler(async (req: Request, { params }: { params: { id: string } }) => {
  const u = await requirePlayer();
  const b = await body(req);
  if (b.action === 'register') return ok(await register(params.id, u));
  if (b.action === 'unregister') return ok(await unregister(params.id, u.id));
  if (b.action === 'start') return ok(await fillAndStart(params.id, u.id));
  throw new HttpError(400, 'Unknown action');
});
