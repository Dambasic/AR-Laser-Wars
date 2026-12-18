-- AR LASER WARS — Phase 4 Supabase Persistence Schema
-- Execute this SQL in your Supabase project SQL editor.
-- Service-role credentials MUST stay on the Node.js backend only (never in client code).

create extension if not exists "pgcrypto";

-- 1. Players (persistent operator identity keyed by browser session token or auth id)
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  session_token text unique not null,
  callsign text not null check (char_length(callsign) between 2 and 16),
  last_device_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Game Rooms (private room metadata)
create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null check (char_length(room_code) = 6),
  room_name text not null,
  mode text not null check (mode in ('ffa', 'tdm')),
  max_players integer not null default 8 check (max_players between 2 and 8),
  host_player_id uuid references public.players(id) on delete set null,
  status text not null default 'lobby' check (status in ('lobby', 'loading', 'active', 'ended', 'closed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

-- 3. Match History (summary per completed match)
create table if not exists public.match_history (
  id uuid primary key default gen_random_uuid(),
  match_client_id text unique not null,
  room_code text not null,
  room_name text not null,
  mode text not null check (mode in ('ffa', 'tdm')),
  winner_label text not null,
  winner_team text check (winner_team in ('alpha', 'bravo', 'solo') or winner_team is null),
  end_reason text not null check (end_reason in ('score-limit', 'time-expired', 'host-ended', 'forfeit')),
  alpha_score integer not null default 0,
  bravo_score integer not null default 0,
  duration_seconds integer not null default 0,
  started_at timestamptz not null,
  ended_at timestamptz not null default now()
);

-- 4. Match Results (per-player final placement in a match)
create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.match_history(id) on delete cascade,
  player_id uuid references public.players(id) on delete set null,
  player_session_id text not null,
  callsign text not null,
  team text not null check (team in ('alpha', 'bravo', 'solo')),
  score integer not null default 0,
  kills integer not null default 0,
  deaths integer not null default 0,
  rank integer not null default 1,
  created_at timestamptz not null default now()
);

-- 5. Player Statistics (aggregated lifetime stats)
create table if not exists public.player_statistics (
  player_id uuid primary key references public.players(id) on delete cascade,
  matches_played integer not null default 0,
  matches_won integer not null default 0,
  total_kills integer not null default 0,
  total_deaths integer not null default 0,
  total_score integer not null default 0,
  highest_match_score integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_game_rooms_code on public.game_rooms(room_code);
create index if not exists idx_match_history_room_code on public.match_history(room_code);
create index if not exists idx_match_results_match_id on public.match_results(match_id);

-- Lock down direct public/anon table access; backend uses SUPABASE_SERVICE_ROLE_KEY.
alter table public.players enable row level security;
alter table public.game_rooms enable row level security;
alter table public.match_history enable row level security;
alter table public.match_results enable row level security;
alter table public.player_statistics enable row level security;
