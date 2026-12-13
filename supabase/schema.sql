-- ============================================================================
-- TripSim Supabase Database Schema (Username + Password — NO Email Required)
-- ============================================================================
-- How to run:
-- 1. Open Supabase Dashboard -> SQL Editor -> New Query
-- 2. Paste this entire script and click "Run"
-- 3. No Email provider or "Confirm email" toggle is needed!
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Users table (Username + bcrypt Password Hash, NO email column)
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  display_name text not null check (char_length(display_name) between 1 and 80),
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- 2. Sessions table (Cryptographically random 256-bit bearer tokens)
create table if not exists public.app_sessions (
  token text primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now()
);

create index if not exists idx_app_sessions_user
  on public.app_sessions (user_id);

-- 3. Saved trips table linked to app_users
create table if not exists public.user_trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.app_users(id) on delete cascade,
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

create index if not exists idx_user_trips_owner_created
  on public.user_trips (owner_id, created_at desc);

create or replace function public.set_user_trips_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_trips_updated_at on public.user_trips;
create trigger trg_user_trips_updated_at
  before update on public.user_trips
  for each row
  execute function public.set_user_trips_updated_at();

-- 4. Lock down direct table access (all client calls go through validated RPCs)
alter table public.app_users enable row level security;
alter table public.app_sessions enable row level security;
alter table public.user_trips enable row level security;

revoke all on table public.app_users from anon, authenticated;
revoke all on table public.app_sessions from anon, authenticated;
revoke all on table public.user_trips from anon, authenticated;

-- 5. Internal session verification helper (not callable directly by clients)
create or replace function public._tripsim_require_user(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    raise exception 'UNAUTHORIZED: Please sign in first.';
  end if;

  select s.user_id
    into v_user_id
  from public.app_sessions s
  where s.token = trim(p_token)
    and s.expires_at > now()
  limit 1;

  if v_user_id is null then
    raise exception 'UNAUTHORIZED: Session expired. Please sign in again.';
  end if;

  return v_user_id;
end;
$$;

revoke all on function public._tripsim_require_user(text) from public, anon, authenticated;

-- 6. Public RPC: Register with Username + Password (NO Email)
create or replace function public.tripsim_register(
  p_username text,
  p_password text,
  p_display_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_username text;
  v_display text;
  v_user public.app_users%rowtype;
  v_token text;
begin
  v_username := lower(regexp_replace(trim(coalesce(p_username, '')), '\s+', '', 'g'));
  if v_username !~ '^[a-z0-9][a-z0-9._-]{2,31}$' then
    raise exception 'INVALID_USERNAME: Username must be 3-32 characters (letters, numbers, ".", "_", "-") and start with a letter or number.';
  end if;

  if char_length(coalesce(p_password, '')) < 6 then
    raise exception 'WEAK_PASSWORD: Password must be at least 6 characters.';
  end if;

  if exists (select 1 from public.app_users where username = v_username) then
    raise exception 'USERNAME_TAKEN: This username is already taken. Please sign in or pick another.';
  end if;

  v_display := left(coalesce(nullif(trim(p_display_name), ''), v_username), 80);

  insert into public.app_users (username, display_name, password_hash)
  values (v_username, v_display, crypt(p_password, gen_salt('bf')))
  returning * into v_user;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.app_sessions (token, user_id)
  values (v_token, v_user.id);

  return jsonb_build_object(
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'displayName', v_user.display_name,
      'createdAtMs', (extract(epoch from v_user.created_at) * 1000)::bigint
    ),
    'sessionToken', v_token
  );
end;
$$;

-- 7. Public RPC: Login with Username + Password
create or replace function public.tripsim_login(
  p_username text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_username text;
  v_user public.app_users%rowtype;
  v_token text;
begin
  v_username := lower(regexp_replace(trim(coalesce(p_username, '')), '\s+', '', 'g'));
  if v_username = '' or coalesce(p_password, '') = '' then
    raise exception 'INVALID_CREDENTIALS: Please enter both username and password.';
  end if;

  select *
    into v_user
  from public.app_users
  where username = v_username
  limit 1;

  if not found or v_user.password_hash <> crypt(p_password, v_user.password_hash) then
    raise exception 'INVALID_CREDENTIALS: Incorrect username or password.';
  end if;

  delete from public.app_sessions
  where user_id = v_user.id
    and expires_at <= now();

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.app_sessions (token, user_id)
  values (v_token, v_user.id);

  return jsonb_build_object(
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'displayName', v_user.display_name,
      'createdAtMs', (extract(epoch from v_user.created_at) * 1000)::bigint
    ),
    'sessionToken', v_token
  );
end;
$$;

-- 8. Public RPC: Restore Active Session
create or replace function public.tripsim_me(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user public.app_users%rowtype;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return null;
  end if;

  select u.*
    into v_user
  from public.app_sessions s
  join public.app_users u on u.id = s.user_id
  where s.token = trim(p_token)
    and s.expires_at > now()
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_user.id,
    'username', v_user.username,
    'displayName', v_user.display_name,
    'createdAtMs', (extract(epoch from v_user.created_at) * 1000)::bigint
  );
end;
$$;

-- 9. Public RPC: Sign Out
create or replace function public.tripsim_logout(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_token is not null and length(trim(p_token)) > 0 then
    delete from public.app_sessions where token = trim(p_token);
  end if;
  return true;
end;
$$;

-- 10. Public RPC: List User Trips
create or replace function public.tripsim_list_trips(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_result jsonb;
begin
  v_user_id := public._tripsim_require_user(p_token);

  select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
    into v_result
  from (
    select
      t.created_at,
      jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'origin', t.origin,
        'destination', t.destination,
        'month', t.month,
        'startDate', t.start_date,
        'endDate', t.end_date,
        'days', t.days,
        'travelers', t.travelers,
        'travelerType', t.traveler_type,
        'budgetTier', t.budget_tier,
        'totalBudgetInr', t.total_budget_inr,
        'diet', t.diet,
        'interests', to_jsonb(t.interests),
        'estimatedTotalInr', t.estimated_total_inr,
        'estimatedTotalLabel', t.estimated_total_label,
        'summaryText', t.summary_text,
        'imageKey', t.image_key,
        'simulationData', t.simulation_data,
        'createdAtMs', (extract(epoch from t.created_at) * 1000)::bigint,
        'updatedAtMs', (extract(epoch from t.updated_at) * 1000)::bigint
      ) as row_json
    from public.user_trips t
    where t.owner_id = v_user_id
    order by t.created_at desc
    limit 50
  ) sub;

  return coalesce(v_result, '[]'::jsonb);
end;
$$;

-- 11. Public RPC: Save Trip
create or replace function public.tripsim_save_trip(p_token text, p_trip jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_trip_id uuid;
  v_days integer;
  v_travelers integer;
  v_budget_tier text;
  v_diet text;
  v_traveler_type text;
begin
  v_user_id := public._tripsim_require_user(p_token);

  v_days := least(30, greatest(1, coalesce((p_trip->>'days')::integer, 1)));
  v_travelers := least(20, greatest(1, coalesce((p_trip->>'travelers')::integer, 1)));
  v_budget_tier := case
    when (p_trip->>'budgetTier') in ('Budget', 'Mid-range', 'Luxury') then (p_trip->>'budgetTier')
    else 'Mid-range'
  end;
  v_diet := case
    when (p_trip->>'diet') in ('Veg', 'Non-veg') then (p_trip->>'diet')
    else 'Veg'
  end;
  v_traveler_type := case
    when (p_trip->>'travelerType') in ('Solo', 'Couple', 'Family', 'Group') then (p_trip->>'travelerType')
    else null
  end;

  insert into public.user_trips (
    owner_id,
    title,
    origin,
    destination,
    month,
    start_date,
    end_date,
    days,
    travelers,
    traveler_type,
    budget_tier,
    total_budget_inr,
    diet,
    interests,
    estimated_total_inr,
    estimated_total_label,
    summary_text,
    image_key,
    simulation_data
  )
  values (
    v_user_id,
    left(coalesce(nullif(trim(p_trip->>'title'), ''), 'Simulated Trip'), 160),
    left(coalesce(nullif(trim(p_trip->>'origin'), ''), 'Origin'), 100),
    left(coalesce(nullif(trim(p_trip->>'destination'), ''), 'Destination'), 100),
    left(coalesce(nullif(trim(p_trip->>'month'), ''), 'May'), 30),
    nullif(left(trim(coalesce(p_trip->>'startDate', '')), 20), ''),
    nullif(left(trim(coalesce(p_trip->>'endDate', '')), 20), ''),
    v_days,
    v_travelers,
    v_traveler_type,
    v_budget_tier,
    case
      when (p_trip->>'totalBudgetInr') ~ '^\d+$' and (p_trip->>'totalBudgetInr')::integer > 0
      then least(100000000, (p_trip->>'totalBudgetInr')::integer)
      else null
    end,
    v_diet,
    coalesce(
      array(
        select left(trim(elem), 40)
        from jsonb_array_elements_text(coalesce(p_trip->'interests', '[]'::jsonb)) as elem
        where length(trim(elem)) > 0
        limit 10
      ),
      '{}'::text[]
    ),
    least(100000000, greatest(0, coalesce((p_trip->>'estimatedTotalInr')::integer, 0))),
    left(coalesce(nullif(trim(p_trip->>'estimatedTotalLabel'), ''), 'Estimated budget'), 100),
    left(coalesce(trim(p_trip->>'summaryText'), ''), 300),
    left(coalesce(nullif(trim(p_trip->>'imageKey'), ''), 'default'), 40),
    coalesce(p_trip->'simulationData', '{}'::jsonb)
  )
  returning id into v_trip_id;

  return v_trip_id;
end;
$$;

-- 12. Public RPC: Seed Sample Trips
create or replace function public.tripsim_seed_trips(p_token text, p_trips jsonb)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_item jsonb;
  v_count integer := 0;
begin
  perform public._tripsim_require_user(p_token);

  for v_item in
    select value from jsonb_array_elements(coalesce(p_trips, '[]'::jsonb)) limit 10
  loop
    perform public.tripsim_save_trip(p_token, v_item);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 13. Public RPC: Delete Own Trip
create or replace function public.tripsim_delete_trip(p_token text, p_trip_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
begin
  v_user_id := public._tripsim_require_user(p_token);

  delete from public.user_trips
  where id = p_trip_id
    and owner_id = v_user_id;

  return found;
end;
$$;

-- 14. Grant execute permissions for Supabase anon/authenticated RPC calls
grant usage on schema public to anon, authenticated;
grant execute on function public.tripsim_register(text, text, text) to anon, authenticated;
grant execute on function public.tripsim_login(text, text) to anon, authenticated;
grant execute on function public.tripsim_me(text) to anon, authenticated;
grant execute on function public.tripsim_logout(text) to anon, authenticated;
grant execute on function public.tripsim_list_trips(text) to anon, authenticated;
grant execute on function public.tripsim_save_trip(text, jsonb) to anon, authenticated;
grant execute on function public.tripsim_seed_trips(text, jsonb) to anon, authenticated;
grant execute on function public.tripsim_delete_trip(text, uuid) to anon, authenticated;
