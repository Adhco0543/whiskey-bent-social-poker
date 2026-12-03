import { requirePlayer, requireUser } from '@/lib/auth';
import { handler, ok } from '@/lib/http';
import { claimDaily, rewardStatus } from '@/lib/rewards';
export const dynamic = 'force-dynamic';
export const GET = handler(async () => { const u = await requireUser(); return ok(await rewardStatus(u)); });
export const POST = handler(async () => { const u = await requirePlayer(); return ok(await claimDaily(u)); });
