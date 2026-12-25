-- À exécuter UNE FOIS dans Supabase (SQL Editor) pour une base déjà créée.
-- Autorise le nouveau type d'incident « child » (enfant malade avec justificatif).
-- Sans ce script, l'enregistrement d'un tel incident est refusé par la base.

alter table public.incidents drop constraint if exists incidents_type_check;
alter table public.incidents
  add constraint incidents_type_check
  check (type in ('late', 'less', 'extra', 'recovered', 'vacation', 'child', 'unpaid', 'sick', 'absence'));
