import { requirePlayer } from '@/lib/auth';
import { handler, ok } from '@/lib/http';
import { registerSng } from '@/lib/tournaments';
export const POST = handler(async (_req: Request, { params }: { params: { id: string } }) => {
  const u = await requirePlayer();
  return ok({ tournamentId: await registerSng(params.id, u) });
});
