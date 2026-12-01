-- À exécuter UNE FOIS dans Supabase (SQL Editor), après setup-access.sql.
-- Donne à la comptable un accès en LECTURE SEULE aux données : elle peut les consulter
-- (heures hebdomadaires, fiche mensuelle) mais ne peut rien modifier.
--
-- Ensuite, pour chaque comptable :
--   1) Authentication → Users → « Add user » (e-mail + mot de passe, cochez « Auto Confirm User »).
--   2) Autoriser son e-mail :
--        insert into public.accountants (email) values ('adresse.comptable@exemple.fr');
--      Pour retirer l'accès : delete from public.accountants where email = 'adresse.comptable@exemple.fr';

create table if not exists public.accountants (email text primary key);

alter table public.accountants enable row level security;
revoke all on public.accountants from anon;
grant select, insert, update, delete on public.accountants to authenticated;
drop policy if exists "owner full access" on public.accountants;
create policy "owner full access" on public.accountants
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create or replace function public.is_accountant()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.accountants
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
$$;

-- Rôle du compte connecté : 'owner', 'accountant' ou 'none'.
create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_owner() then 'owner'
    when public.is_accountant() then 'accountant'
    else 'none'
  end
$$;

revoke all on function public.is_accountant() from public, anon;
revoke all on function public.app_role() from public, anon;
grant execute on function public.is_accountant() to authenticated;
grant execute on function public.app_role() to authenticated;

-- Lecture seule : aucune politique d'écriture n'est créée pour la comptable.
do $$
declare
  t text;
begin
  foreach t in array array[
    'dentists', 'assistants', 'custom_days', 'shifts', 'incidents', 'rest_days',
    'holidays', 'week_people', 'frozen_days', 'app_patches', 'settings'
  ] loop
    execute format('drop policy if exists "accountant read" on public.%I', t);
    execute format(
      'create policy "accountant read" on public.%I for select to authenticated using (public.is_accountant())',
      t
    );
  end loop;
end $$;
