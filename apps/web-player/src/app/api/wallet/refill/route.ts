import { requirePlayer } from '@/lib/auth';
import { handler, ok } from '@/lib/http';
import { refill } from '@/lib/rewards';
export const POST = handler(async () => { const u = await requirePlayer(); return ok(await refill(u.id)); });
