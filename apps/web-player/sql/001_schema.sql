-- Whiskey Bent Social Poker schema
create extension if not exists pgcrypto;
create extension if not exists citext;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  username citext not null unique,
  password_hash text not null,
  role text not null default 'player' check (role in ('player','admin')),
  state char(2) not null,
  birth_date date not null,
  gc_balance bigint not null default 0 check (gc_balance >= 0),
  sc_balance numeric(12,2) not null default 0 check (sc_balance >= 0),
  banned boolean not null default false,
  self_excluded_until timestamptz,
  last_refill_at timestamptz,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists ledger (
  id bigserial primary key,
  user_id uuid not null references users(id) on delete cascade,
  currency text not null check (currency in ('GC','SC')),
  amount numeric(14,2) not null,
  balance_after numeric(14,2) not null,
  kind text not null,
  ref text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists ledger_user_idx on ledger(user_id, created_at desc);

create table if not exists daily_logins (
  user_id uuid not null references users(id) on delete cascade,
  login_date date not null,
  day int not null,
  amount numeric(12,2) not null,
  primary key (user_id, login_date)
);

create table if not exists tournaments (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('sng','mtt')),
  name text not null,
  variant text not null check (variant in ('NLH','PLO')),
  buy_in bigint not null default 0,
  starting_stack int not null default 1500,
  seats_per_table int not null default 6,
  max_players int not null default 6,
  min_players int not null default 2,
  bot_fill int not null default 0,
  level_minutes numeric(5,2) not null default 4,
  levels jsonb not null,
  payout_pct jsonb,
  guarantee bigint not null default 0,
  prize_pool bigint not null default 0,
  late_reg_levels int not null default 0,
  start_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  first_reg_at timestamptz,
  status text not null default 'registering' check (status in ('registering','running','complete','cancelled')),
  template_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists tournaments_status_idx on tournaments(status, start_at);

create table if not exists sng_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  variant text not null check (variant in ('NLH','PLO')),
  seats int not null default 6,
  buy_in bigint not null,
  starting_stack int not null default 1500,
  level_minutes numeric(5,2) not null default 3,
  bot_fill_seconds int not null default 45,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists poker_tables (
  id text primary key,
  kind text not null check (kind in ('cash','sng','mtt')),
  name text not null,
  variant text not null,
  currency text not null,
  config jsonb not null default '{}'::jsonb,
  state jsonb not null,
  version int not null default 0,
  due_at timestamptz,
  tournament_id uuid references tournaments(id) on delete cascade,
  status text not null default 'open' check (status in ('open','closed')),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists poker_tables_t_idx on poker_tables(tournament_id);

create table if not exists tournament_entries (
  id bigserial primary key,
  tournament_id uuid not null references tournaments(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  bot_name text,
  place int,
  prize bigint not null default 0,
  table_id text,
  busted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists tournament_entries_user on tournament_entries(tournament_id, user_id) where user_id is not null;

create table if not exists hands (
  id bigserial primary key,
  table_id text not null,
  hand_no int not null,
  variant text not null,
  kind text not null,
  tournament_id uuid,
  record jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists hands_table_idx on hands(table_id, hand_no desc);

create table if not exists hand_players (
  hand_id bigint not null references hands(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  net bigint not null,
  currency text not null,
  created_at timestamptz not null default now(),
  primary key (hand_id, user_id)
);
create index if not exists hand_players_user_idx on hand_players(user_id, created_at desc);

create table if not exists login_attempts (
  key text not null,
  at timestamptz not null default now()
);
create index if not exists login_attempts_idx on login_attempts(key, at);

create table if not exists audit_log (
  id bigserial primary key,
  actor_id uuid,
  action text not null,
  target text,
  details jsonb,
  at timestamptz not null default now()
);

create table if not exists compliance_states (
  state char(2) primary key,
  name text not null,
  allowed boolean not null default true,
  sc_allowed boolean not null default true,
  min_age int not null default 18,
  note text
);

create table if not exists settings (
  key text primary key,
  value jsonb not null
);
