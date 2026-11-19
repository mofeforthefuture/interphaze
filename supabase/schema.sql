-- =====================================================================
--  PhazeWheel — Supabase schema
--  Paste this whole file into Supabase → SQL Editor → New query → Run.
--  Safe to re-run: tables use IF NOT EXISTS, functions use OR REPLACE,
--  seed rows use ON CONFLICT DO NOTHING.
-- =====================================================================

-- ---------------------------------------------------------------------
--  Tables
-- ---------------------------------------------------------------------
create table if not exists public.churches (
  id    serial primary key,
  name  text not null unique,
  sort  int  not null default 0
);

create table if not exists public.gifts (
  id        serial primary key,
  name      text not null unique,
  quantity  int  not null default 1 check (quantity >= 0),
  given     int  not null default 0 check (given >= 0),
  sort      int  not null default 0,
  constraint gifts_given_le_quantity check (given <= quantity)
);

-- One-row settings table. Change admin_pin and event_code before the event.
create table if not exists public.settings (
  id                     int primary key default 1 check (id = 1),
  is_open                boolean not null default true,
  max_spins              int     not null default 3   check (max_spins between 1 and 100),
  win_chance             numeric not null default 0.3 check (win_chance > 0 and win_chance <= 1),
  guarantee_each_church  boolean not null default true,
  event_code             text             default 'ENVOYS2026',
  admin_pin              text    not null default 'change-me'
);

create table if not exists public.players (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  church_id   int  not null references public.churches(id),
  device_id   text not null unique,
  spins_used  int  not null default 0,
  gift_id     int  references public.gifts(id),
  won_at      timestamptz,
  collected   boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists players_church_winners_idx
  on public.players (church_id) where gift_id is not null;

create table if not exists public.spins (
  id          bigserial primary key,
  player_id   uuid not null references public.players(id) on delete cascade,
  result      text not null check (result in ('gift', 'spin_again')),
  gift_id     int  references public.gifts(id),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
--  Seed data
-- ---------------------------------------------------------------------
insert into public.settings (id) values (1) on conflict do nothing;

insert into public.churches (name, sort) values
  ('Envoys HQ',          1),
  ('Envoys Ikorodu',     2),
  ('Envoys Sango',       3),
  ('Envoys Abule Egba',  4),
  ('Envoys Everywhere',  5),
  ('Envoys Ketu',        6)
on conflict (name) do nothing;

-- 19 gifts. Rename them / change quantity in Table Editor → gifts.
insert into public.gifts (name, quantity, sort) values
  ('Bluetooth Speaker', 1,  1),
  ('Wireless Earbuds',  1,  2),
  ('Power Bank',        1,  3),
  ('Smart Watch',       1,  4),
  ('Study Bible',       1,  5),
  ('Branded Hoodie',    1,  6),
  ('Branded T-Shirt',   1,  7),
  ('Water Bottle',      1,  8),
  ('Coffee Mug',        1,  9),
  ('Journal & Pen',     1, 10),
  ('Phone Stand',       1, 11),
  ('Tote Bag',          1, 12),
  ('Gift Voucher',      1, 13),
  ('Inspirational Book',1, 14),
  ('Face Cap',          1, 15),
  ('Wall Clock',        1, 16),
  ('Desk Lamp',         1, 17),
  ('Perfume',           1, 18),
  ('Snack Hamper',      1, 19)
on conflict (name) do nothing;

-- ---------------------------------------------------------------------
--  Row Level Security
--  Visitors may only READ churches and gifts. Every write goes through
--  the SECURITY DEFINER functions below, so nobody can award themselves
--  a prize from the browser console.
-- ---------------------------------------------------------------------
alter table public.churches enable row level security;
alter table public.gifts    enable row level security;
alter table public.settings enable row level security;
alter table public.players  enable row level security;
alter table public.spins    enable row level security;

drop policy if exists "public read churches" on public.churches;
create policy "public read churches" on public.churches
  for select to anon, authenticated using (true);

drop policy if exists "public read gifts" on public.gifts;
create policy "public read gifts" on public.gifts
  for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------
--  Internal helpers (not callable from the browser)
-- ---------------------------------------------------------------------
create or replace function public._player_state(p_id uuid)
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'id',          p.id,
    'name',        p.name,
    'church_id',   p.church_id,
    'church',      c.name,
    'spins_used',  p.spins_used,
    'max_spins',   s.max_spins,
    'spins_left',  greatest(s.max_spins - p.spins_used, 0),
    'gift',        case when g.id is null then null
                        else json_build_object('id', g.id, 'name', g.name) end,
    'won_at',      p.won_at,
    'claim_code',  upper(left(replace(p.id::text, '-', ''), 6))
  )
  from players p
  join churches c on c.id = p.church_id
  cross join settings s
  left join gifts g on g.id = p.gift_id
  where p.id = p_id and s.id = 1;
$$;

create or replace function public._check_admin(p_pin text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from settings where id = 1 and admin_pin = p_pin) then
    perform pg_sleep(1);            -- slows down PIN guessing
    raise exception 'Wrong admin PIN.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
--  Public functions (called by the spin page)
-- ---------------------------------------------------------------------
create or replace function public.get_public_config()
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'is_open',       is_open,
    'max_spins',     max_spins,
    'code_required', coalesce(event_code, '') <> ''
  )
  from settings where id = 1;
$$;

create or replace function public.register_player(
  p_name text, p_church_id int, p_device_id text, p_event_code text default null
)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  s      settings%rowtype;
  v_id   uuid;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  select * into s from settings where id = 1;

  if not s.is_open then
    raise exception 'The wheel is closed right now.';
  end if;
  if coalesce(s.event_code, '') <> ''
     and upper(btrim(coalesce(p_event_code, ''))) <> upper(s.event_code) then
    raise exception 'Please scan the QR code at the venue to join.';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'Please enter your name (2–60 characters).';
  end if;
  if not exists (select 1 from churches where id = p_church_id) then
    raise exception 'Please select your church.';
  end if;
  if p_device_id is null or char_length(p_device_id) < 16 then
    raise exception 'Could not identify this device. Please reload the page.';
  end if;

  -- One player per device: re-registering on the same phone returns the
  -- existing player, so people can't reset their spins by re-entering.
  insert into players (name, church_id, device_id)
  values (v_name, p_church_id, p_device_id)
  on conflict (device_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from players where device_id = p_device_id;
  end if;

  return _player_state(v_id);
end;
$$;

create or replace function public.get_player(p_player_id uuid, p_device_id text)
returns json
language sql stable security definer set search_path = public
as $$
  select _player_state(id) from players
  where id = p_player_id and device_id = p_device_id;
$$;

-- The spin itself. The result is decided HERE, on the server; the page
-- only animates the wheel to whatever this returns.
--
-- Fairness rule ("at least one winner per church"), when
-- settings.guarantee_each_church is on:
--   * A church that already has a winner can only win while there are
--     MORE prizes left than churches still waiting for their first
--     winner. Those last prizes are held back for the waiting churches.
--   * For a church still waiting, a player's final spin is a guaranteed
--     win. So the first person from each church to use up their spins
--     wins, if nobody from that church has won earlier.
create or replace function public.spin(p_player_id uuid, p_device_id text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  s             settings%rowtype;
  p             players%rowtype;
  g             gifts%rowtype;
  v_remaining   int;
  v_needing     int;
  v_church_has  boolean;
  v_last        boolean;
  v_win         boolean;
begin
  -- Serialise spins so two phones can never take the same last prize.
  perform pg_advisory_xact_lock(4207191);

  select * into s from settings where id = 1;
  if not s.is_open then
    raise exception 'The wheel is closed right now.';
  end if;

  select * into p from players
  where id = p_player_id and device_id = p_device_id
  for update;
  if not found then
    raise exception 'Player not found. Please register again.';
  end if;

  if p.gift_id is not null then
    return json_build_object('result', 'already_won', 'player', _player_state(p.id));
  end if;
  if p.spins_used >= s.max_spins then
    return json_build_object('result', 'no_spins', 'player', _player_state(p.id));
  end if;

  select coalesce(sum(quantity - given), 0) into v_remaining from gifts;
  if v_remaining <= 0 then
    return json_build_object('result', 'sold_out', 'player', _player_state(p.id));
  end if;

  select count(*) into v_needing
  from churches c
  where not exists (
    select 1 from players w where w.church_id = c.id and w.gift_id is not null
  );

  v_church_has := exists (
    select 1 from players w where w.church_id = p.church_id and w.gift_id is not null
  );
  v_last := p.spins_used + 1 >= s.max_spins;

  if s.guarantee_each_church and not v_church_has then
    v_win := v_last or random() < s.win_chance;
  elsif s.guarantee_each_church and v_remaining <= v_needing then
    v_win := false;                       -- prize is reserved for another church
  else
    v_win := random() < s.win_chance;
  end if;

  if v_win then
    -- Weighted random pick by how many of each gift are left.
    select * into g from gifts
    where quantity > given
    order by -ln(1 - random()) / (quantity - given)
    limit 1;

    update gifts set given = given + 1 where id = g.id;
    update players
       set spins_used = spins_used + 1, gift_id = g.id, won_at = now()
     where id = p.id;
    insert into spins (player_id, result, gift_id) values (p.id, 'gift', g.id);

    return json_build_object(
      'result', 'gift', 'gift_id', g.id, 'gift_name', g.name,
      'player', _player_state(p.id)
    );
  end if;

  update players set spins_used = spins_used + 1 where id = p.id;
  insert into spins (player_id, result) values (p.id, 'spin_again');

  return json_build_object('result', 'spin_again', 'player', _player_state(p.id));
end;
$$;

-- ---------------------------------------------------------------------
--  Admin functions (PIN protected; used by admin.html)
-- ---------------------------------------------------------------------
create or replace function public.admin_dashboard(p_pin text)
returns json
language plpgsql security definer set search_path = public
as $$
begin
  perform _check_admin(p_pin);

  return json_build_object(
    'settings', (
      select json_build_object(
        'is_open', is_open, 'max_spins', max_spins, 'win_chance', win_chance,
        'guarantee_each_church', guarantee_each_church, 'event_code', event_code)
      from settings where id = 1
    ),
    'churches', (
      select coalesce(json_agg(x order by x.sort), '[]'::json) from (
        select c.id, c.name, c.sort,
               count(p.id)      as players,
               count(p.gift_id) as winners
        from churches c
        left join players p on p.church_id = c.id
        group by c.id
      ) x
    ),
    'gifts', (
      select coalesce(json_agg(json_build_object(
               'id', id, 'name', name, 'quantity', quantity, 'given', given)
             order by sort, id), '[]'::json)
      from gifts
    ),
    'winners', (
      select coalesce(json_agg(json_build_object(
               'id', p.id, 'name', p.name, 'church', c.name, 'gift', g.name,
               'won_at', p.won_at, 'collected', p.collected,
               'claim_code', upper(left(replace(p.id::text, '-', ''), 6)))
             order by p.won_at desc), '[]'::json)
      from players p
      join churches c on c.id = p.church_id
      join gifts g    on g.id = p.gift_id
    ),
    'totals', json_build_object(
      'players',     (select count(*) from players),
      'spins',       (select count(*) from spins),
      'prizes_left', (select coalesce(sum(quantity - given), 0) from gifts)
    )
  );
end;
$$;

create or replace function public.admin_update_settings(p_pin text, p_settings jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform _check_admin(p_pin);

  update settings set
    is_open               = coalesce((p_settings->>'is_open')::boolean, is_open),
    max_spins             = coalesce((p_settings->>'max_spins')::int, max_spins),
    win_chance            = coalesce((p_settings->>'win_chance')::numeric, win_chance),
    guarantee_each_church = coalesce((p_settings->>'guarantee_each_church')::boolean,
                                     guarantee_each_church),
    event_code            = case when p_settings ? 'event_code'
                                 then nullif(btrim(p_settings->>'event_code'), '')
                                 else event_code end
  where id = 1;
end;
$$;

create or replace function public.admin_set_collected(
  p_pin text, p_player_id uuid, p_collected boolean
)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform _check_admin(p_pin);
  update players set collected = p_collected where id = p_player_id;
end;
$$;

-- Wipes all players and spins and puts every gift back in stock.
create or replace function public.admin_reset(p_pin text, p_confirm text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform _check_admin(p_pin);
  if p_confirm is distinct from 'RESET' then
    raise exception 'Type RESET to confirm.';
  end if;
  perform pg_advisory_xact_lock(4207191);
  delete from spins   where id is not null;
  delete from players where id is not null;
  update gifts set given = 0 where given <> 0;
end;
$$;

-- ---------------------------------------------------------------------
--  Permissions: only the functions the pages need are callable.
-- ---------------------------------------------------------------------
revoke all on function public._player_state(uuid)  from public, anon, authenticated;
revoke all on function public._check_admin(text)   from public, anon, authenticated;

revoke all on function public.get_public_config()                        from public;
revoke all on function public.register_player(text, int, text, text)    from public;
revoke all on function public.get_player(uuid, text)                     from public;
revoke all on function public.spin(uuid, text)                           from public;
revoke all on function public.admin_dashboard(text)                      from public;
revoke all on function public.admin_update_settings(text, jsonb)         from public;
revoke all on function public.admin_set_collected(text, uuid, boolean)   from public;
revoke all on function public.admin_reset(text, text)                    from public;

grant execute on function public.get_public_config()                      to anon, authenticated;
grant execute on function public.register_player(text, int, text, text)  to anon, authenticated;
grant execute on function public.get_player(uuid, text)                   to anon, authenticated;
grant execute on function public.spin(uuid, text)                         to anon, authenticated;
grant execute on function public.admin_dashboard(text)                    to anon, authenticated;
grant execute on function public.admin_update_settings(text, jsonb)       to anon, authenticated;
grant execute on function public.admin_set_collected(text, uuid, boolean) to anon, authenticated;
grant execute on function public.admin_reset(text, text)                  to anon, authenticated;
