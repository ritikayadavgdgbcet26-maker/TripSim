-- ============================================================================
-- TripSim Supabase Database Schema & Row Level Security (RLS)
-- ============================================================================
-- How to run:
-- 1. Open your Supabase Project Dashboard -> SQL Editor -> New Query
-- 2. Paste this entire script and click "Run"
-- 3. For instant Username + Password sign-up (without email verification):
--    Go to Authentication -> Providers -> Email -> turn OFF "Confirm email" -> Save
-- ============================================================================

create extension if not exists pgcrypto;

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  origin text not null check (char_length(origin) between 1 and 100),
  destination text not null check (char_length(destination) between 1 and 100),
  month text not null default 'May' check (char_length(month) between 1 and 30),
  start_date text,
  end_date text,
  days integer not null default 1 check (days between 1 and 30),
  travelers integer not null default 1 check (travelers between 1 and 20),
  traveler_type text check (traveler_type is null or traveler_type in ('Solo', 'Couple', 'Family', 'Group')),
  budget_tier text not null default 'Mid-range' check (budget_tier in ('Budget', 'Mid-range', 'Luxury')),
  total_budget_inr integer check (total_budget_inr is null or total_budget_inr >= 0),
  diet text not null default 'Veg' check (diet in ('Veg', 'Non-veg')),
  interests text[] not null default '{}',
  estimated_total_inr integer not null default 0 check (estimated_total_inr >= 0),
  estimated_total_label text not null default 'Estimated budget',
  summary_text text not null default '',
  image_key text not null default 'default',
  simulation_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_trips_owner_created
  on public.trips (owner_id, created_at desc);

create or replace function public.set_trips_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_trips_updated_at on public.trips;
create trigger trg_trips_updated_at
  before update on public.trips
  for each row
  execute function public.set_trips_updated_at();

-- Enable Row Level Security so users can only access their own saved trips
alter table public.trips enable row level security;

drop policy if exists "Users can view their own trips" on public.trips;
create policy "Users can view their own trips"
  on public.trips
  for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "Users can insert their own trips" on public.trips;
create policy "Users can insert their own trips"
  on public.trips
  for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "Users can update their own trips" on public.trips;
create policy "Users can update their own trips"
  on public.trips
  for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Users can delete their own trips" on public.trips;
create policy "Users can delete their own trips"
  on public.trips
  for delete
  to authenticated
  using (auth.uid() = owner_id);
