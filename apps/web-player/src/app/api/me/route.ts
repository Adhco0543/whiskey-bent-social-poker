import { currentUser } from '@/lib/auth';
import { handler, ok } from '@/lib/http';
import { getSettings, scEligible, stateRule } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const u = await currentUser();
  if (!u) return ok({ user: null });
  const s = await getSettings();
  const rule = await stateRule(u.state);
  return ok({
    user: {
      id: u.id, email: u.email, username: u.username, role: u.role, state: u.state, stateName: rule?.name ?? u.state,
      gc: Number(u.gc_balance), sc: Number(u.sc_balance), selfExcludedUntil: u.self_excluded_until, createdAt: u.created_at,
    },
    scEligible: await scEligible(u),
    refill: s.refill,
    redemptionsEnabled: false,
  });
});
