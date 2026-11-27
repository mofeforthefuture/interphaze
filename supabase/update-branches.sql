-- =====================================================================
--  Swap the church dropdown to the 13 Envoys branches.
--  Paste into Supabase → SQL Editor → New query → Run. Safe to re-run.
-- =====================================================================

-- Keep the existing Abule Egba row (and anyone registered under it),
-- just renamed to match the new spelling.
update public.churches set name = 'Envoys Abule-Egba'
where name = 'Envoys Abule Egba'
  and not exists (select 1 from public.churches where name = 'Envoys Abule-Egba');

-- Add the branches, in dropdown order.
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
on conflict (name) do update set sort = excluded.sort;

-- Remove churches that aren't branches (Envoys Everywhere, Envoys Ketu).
-- A church that already has players is kept, so nobody's entry breaks;
-- use Reset on the admin page first if you want those gone too.
delete from public.churches c
where c.name not in (
  'Envoys HQ', 'Envoys Ikeja', 'Envoys VI', 'Envoys Yaba', 'Envoys Igando',
  'Envoys Ajah', 'Envoys Sango', 'Envoys Abule-Egba', 'Envoys Oja-Oba',
  'Envoys Iju-Ishaga', 'Envoys Ikorodu', 'Envoys Lotto', 'Envoys Capetown'
)
and not exists (select 1 from public.players p where p.church_id = c.id);

-- Check: should list the 13 branches in order.
select name from public.churches order by sort, id;
