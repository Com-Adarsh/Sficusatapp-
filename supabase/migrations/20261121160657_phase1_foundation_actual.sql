-- Recorded production migration version 20261121160657.
--
-- This file used to be a byte-for-byte copy of 20261121160535_phase1_foundation.sql,
-- so a fresh database (supabase start, CI) failed with
-- 'type "moderation_status" already exists'. Production already has this version
-- recorded, so changing the file does not re-run anything there.
--
-- It now creates only the two pre-Phase-1 production tables that no migration
-- created (see docs/prod-schema-snapshot.sql, "PRE-PHASE-1 PRODUCTION TABLES").
-- 20261121161121 adds policies on them, so they must exist first.
-- Everything is "if not exists", so it is a no-op where they already exist.

create table if not exists public.leaderboard_sessions (
  id uuid primary key,
  ip_hash text,
  started_at timestamptz,
  expires_at timestamptz,
  submitted_at timestamptz
);
alter table public.leaderboard_sessions enable row level security;

create index if not exists leaderboard_sessions_ip_started_idx
  on public.leaderboard_sessions using btree (ip_hash, started_at desc);

create table if not exists public.leaderboard (
  id bigint generated always as identity primary key,
  run_id uuid unique references public.leaderboard_sessions(id),
  player_name text check (char_length(player_name) >= 1 and char_length(player_name) <= 18),
  score integer check (score >= 0 and score <= 2000000),
  distance_meters integer check (distance_meters >= 0 and distance_meters <= 25000),
  blockades integer check (blockades >= 0 and blockades <= 5040),
  elapsed_seconds integer check (elapsed_seconds >= 1 and elapsed_seconds <= 3600),
  created_at timestamptz default now()
);
alter table public.leaderboard enable row level security;
