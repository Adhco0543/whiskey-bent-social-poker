# Whiskey Bent Social Poker

Free-to-play social poker with a Western soul. Players use Gold Coins (GC) for entertainment play. Sweeps Coins (SC) are given away free through promotions where permitted. SC redemptions are switched off in code until a gaming attorney has reviewed the program.

## What's in the app

The whole platform lives in **`apps/web-player`**. It's one Next.js 14 app with a Postgres database.

- **Games:** No-Limit Hold'em and Pot-Limit Omaha, with side pots, odd chips, heads-up rules, min-raise and incomplete-raise rules, and a cryptographically secure shuffle.
- **Cash tables:** GC tables have computer players (always labeled BOT) to keep games running. SC tables seat people only.
- **Sit & Go:** single-table tournaments that start when full. Bots fill empty seats after a short wait, or right away with "Start now".
- **Multi-table tournaments:** a recurring schedule plus one-off events from the admin portal. Includes late registration, guarantees, blind levels with antes, table balancing and merging, and payouts.
- **Player features:** wallet and ledger, free GC refills, a 30-day daily reward ladder, hand history with full replays, leaderboards, self-exclusion breaks, and password changes.
- **Admin portal (`/admin`):** overview stats; players (balance adjustments with a reason, ban, role, clear exclusion); cash tables; tournaments, Sit & Go templates and the recurring schedule; per-state compliance switches; settings; recent hands; audit log.

## Architecture

| Path | Purpose |
| --- | --- |
| `src/engine/` | Pure poker engine: cards, hand evaluator, game state machine, bots, tournament helpers. No I/O; unit tested. |
| `src/lib/` | Server logic: database, auth (scrypt + signed HTTP-only cookie), wallet ledger, tables, tournaments, rewards, settings, rate limits, audit log. |
| `src/app/api/` | Route handlers used by the UI. |
| `src/app/` | Player and admin pages. |
| `sql/001_schema.sql` | Database schema. `scripts/migrate.ts` applies it and seeds tables, templates, states and settings. It is safe to re-run. |

The tables are serverless-friendly. Game state is stored as JSON in `poker_tables` and updated under row locks. Clients poll about once a second, and each request advances any timers that are due (bot actions, timeouts, next hand, blind levels). The app needs no websocket server or background worker.

## Run it locally

```bash
cd apps/web-player
npm install
cp .env.example .env.local   # then fill in values
npx tsx scripts/migrate.ts   # create tables + seed data
npm run dev                  # http://localhost:3100
npm test                     # engine + tournament tests
```

Environment variables:

- `DATABASE_URL`: a Postgres connection string (Neon, Supabase or local).
- `SESSION_SECRET`: a random string of 32 or more characters.
- `ADMIN_EMAILS`: comma-separated emails that become admins when they sign up.

## Deploying

The app deploys to Vercel from the `apps/web-player` directory, with a Neon Postgres database. Set the three variables above in the Vercel project, run the migration once against the production database, then deploy.

## Legacy code

`apps/api` (NestJS), `apps/realtime`, `apps/web-admin` and `packages/*` are the earlier foundation. They are not used by the current app. They are kept for reference and can be removed later.

## Compliance notes

These notes are not legal advice. Sweepstakes rules vary by state and change often. By default, SC play is switched off in states that commonly restrict sweepstakes gaming. Admins can change any state in **Admin → States**. Before enabling SC prizes or redemptions anywhere, have a gaming attorney review the program, the official rules and the alternate method of entry.
