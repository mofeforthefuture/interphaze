-- =====================================================================
--  Interphaze · Dear Santa — Supabase schema
--  Paste this whole file into Supabase → SQL Editor → New query → Run.
--  Safe to re-run: tables use IF NOT EXISTS, functions use OR REPLACE,
--  seed rows use ON CONFLICT DO NOTHING.
--
--  Every prize is a mystery box. Winners are told apart by a claim code,
--  handed out in order: I001, N001, T001 … spelling INTERPHAZE COMMUNITY.
-- =====================================================================

-- ---------------------------------------------------------------------
--  Upgrade from the first version (19 named gifts). Does nothing on a
--  fresh project. Wins recorded by the old version are not carried over,
--  so use Reset on the admin page after upgrading.
-- ---------------------------------------------------------------------
alter table if exists public.players drop column if exists gift_id;
alter table if exists public.players drop column if exists won_at;
alter table if exists public.spins   drop column if exists gift_id;
drop table if exists public.gifts cascade;

-- ---------------------------------------------------------------------
--  Tables
-- ---------------------------------------------------------------------
create table if not exists public.churches (
  id    serial primary key,
  name  text not null unique,
  sort  int  not null default 0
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
  collected   boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.spins (
  id          bigserial primary key,
  player_id   uuid not null references public.players(id) on delete cascade,
  result      text not null check (result in ('gift', 'spin_again')),
  created_at  timestamptz not null default now()
);

-- The prizes. One row per mystery box; a box is won when player_id is set.
-- Boxes are given out in seq order, so the codes spell INTERPHAZE COMMUNITY.
create table if not exists public.claim_codes (
  seq        int  primary key,
  code       text not null unique,
  player_id  uuid unique references public.players(id) on delete set null,
  won_at     timestamptz
);

-- ---------------------------------------------------------------------
--  Seed data
-- ---------------------------------------------------------------------
insert into public.settings (id) values (1) on conflict do nothing;

-- The Envoys branches. Edit in Table Editor → churches; the dropdown and
-- the "every church wins" rule follow it.
insert into public.churches (name, sort) values
  ('Envoys HQ',          1),
  ('Envoys Ikeja',       2),
  ('Envoys VI',          3),
  ('Envoys Yaba',        4),
  ('Envoys Igando',      5),
  ('Envoys Ajah',        6),
  ('Envoys Sango',       7),
  ('Envoys Abule-Egba',  8),
  ('Envoys Oja-Oba',     9),
  ('Envoys Iju-Ishaga', 10),
  ('Envoys Ikorodu',    11),
  ('Envoys Lotto',      12),
  ('Envoys Capetown',   13)
on conflict (name) do nothing;

insert into public.claim_codes (seq, code) values
  ( 1, 'I001'), ( 2, 'N001'), ( 3, 'T001'), ( 4, 'E001'), ( 5, 'R001'),
  ( 6, 'P001'), ( 7, 'H001'), ( 8, 'A001'), ( 9, 'Z001'), (10, 'E002'),
  (11, 'C001'), (12, 'O001'), (13, 'M001'), (14, 'M002'), (15, 'U001'),
  (16, 'N002'), (17, 'I002'), (18, 'T002'), (19, 'Y001')
on conflict (seq) do nothing;

-- ---------------------------------------------------------------------
--  Row Level Security
--  Visitors may only READ the church list. Every write goes through the
--  SECURITY DEFINER functions below, so nobody can award themselves a
--  prize or read the claim codes from the browser console.
-- ---------------------------------------------------------------------
alter table public.churches    enable row level security;
alter table public.settings    enable row level security;
alter table public.players     enable row level security;
alter table public.spins       enable row level security;
alter table public.claim_codes enable row level security;

drop policy if exists "public read churches" on public.churches;
create policy "public read churches" on public.churches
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
    'won',         cc.code is not null,
    'claim_code',  cc.code,
    'won_at',      cc.won_at
  )
  from players p
  join churches c on c.id = p.church_id
  cross join settings s
  left join claim_codes cc on cc.player_id = p.id
  where p.id = p_id and s.id = 1;
$$;

create or replace function public._prizes_left()
returns int
language sql stable security definer set search_path = public
as $$
  select count(*)::int from claim_codes where player_id is null;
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
    'code_required', coalesce(event_code, '') <> '',
    'prizes_left',   _prizes_left()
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
--     MORE boxes left than churches still waiting for their first
--     winner. Those last boxes are held back for the waiting churches.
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
  v_seq         int;
  v_code        text;
  v_remaining   int;
  v_needing     int;
  v_church_has  boolean;
  v_last        boolean;
  v_win         boolean;
begin
  -- Serialise spins so two phones can never take the same box.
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

  if exists (select 1 from claim_codes where player_id = p.id) then
    return json_build_object('result', 'already_won', 'prizes_left', _prizes_left(),
                             'player', _player_state(p.id));
  end if;
  if p.spins_used >= s.max_spins then
    return json_build_object('result', 'no_spins', 'prizes_left', _prizes_left(),
                             'player', _player_state(p.id));
  end if;

  v_remaining := _prizes_left();
  if v_remaining <= 0 then
    return json_build_object('result', 'sold_out', 'prizes_left', 0,
                             'player', _player_state(p.id));
  end if;

  select count(*) into v_needing
  from churches c
  where not exists (
    select 1 from claim_codes cc join players w on w.id = cc.player_id
    where w.church_id = c.id
  );

  v_church_has := exists (
    select 1 from claim_codes cc join players w on w.id = cc.player_id
    where w.church_id = p.church_id
  );
  v_last := p.spins_used + 1 >= s.max_spins;

  if s.guarantee_each_church and not v_church_has then
    v_win := v_last or random() < s.win_chance;
  elsif s.guarantee_each_church and v_remaining <= v_needing then
    v_win := false;                       -- box is reserved for another church
  else
    v_win := random() < s.win_chance;
  end if;

  update players set spins_used = spins_used + 1 where id = p.id;

  if v_win then
    select seq, code into v_seq, v_code
    from claim_codes where player_id is null
    order by seq limit 1;

    update claim_codes set player_id = p.id, won_at = now() where seq = v_seq;
    insert into spins (player_id, result) values (p.id, 'gift');

    return json_build_object(
      'result', 'win', 'claim_code', v_code, 'prizes_left', _prizes_left(),
      'player', _player_state(p.id)
    );
  end if;

  insert into spins (player_id, result) values (p.id, 'spin_again');

  return json_build_object('result', 'spin_again', 'prizes_left', _prizes_left(),
                           'player', _player_state(p.id));
end;
$$;

-- ---------------------------------------------------------------------
--  Admin functions (PIN protected; used by the /admin page)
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
               count(p.id)       as players,
               count(cc.seq)     as winners
        from churches c
        left join players p      on p.church_id = c.id
        left join claim_codes cc on cc.player_id = p.id
        group by c.id
      ) x
    ),
    'codes', (
      select coalesce(json_agg(json_build_object(
               'seq', cc.seq, 'code', cc.code, 'player_id', p.id, 'name', p.name,
               'church', c.name, 'won_at', cc.won_at, 'collected', coalesce(p.collected, false))
             order by cc.seq), '[]'::json)
      from claim_codes cc
      left join players p  on p.id = cc.player_id
      left join churches c on c.id = p.church_id
    ),
    'totals', json_build_object(
      'players',     (select count(*) from players),
      'spins',       (select count(*) from spins),
      'winners',     (select count(*) from claim_codes where player_id is not null),
      'prizes_left', _prizes_left()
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

-- Wipes all players and spins and frees every claim code.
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
  update claim_codes set player_id = null, won_at = null where player_id is not null;
  delete from spins   where id is not null;
  delete from players where id is not null;
end;
$$;

-- ---------------------------------------------------------------------
--  Permissions: only the functions the pages need are callable.
-- ---------------------------------------------------------------------
revoke all on function public._player_state(uuid)  from public, anon, authenticated;
revoke all on function public._prizes_left()       from public, anon, authenticated;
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
