-- À exécuter UNE FOIS dans Supabase (SQL Editor) après l'import des CSV.
-- 1) Ajoute l'ordre d'affichage des dentistes et du personnel (conserve l'ordre de l'import).
-- 2) Autorise uniquement le compte indiqué à lire et écrire les données.

alter table public.dentists add column if not exists position integer not null default 0;
alter table public.assistants add column if not exists position integer not null default 0;

do $$
begin
  if not exists (select 1 from public.dentists where position <> 0) then
    update public.dentists d set position = r.rn
    from (select id, row_number() over (order by ctid) - 1 as rn from public.dentists) r
    where d.id = r.id;
  end if;
  if not exists (select 1 from public.assistants where position <> 0) then
    update public.assistants a set position = r.rn
    from (select id, row_number() over (order by ctid) - 1 as rn from public.assistants) r
    where a.id = r.id;
  end if;
end $$;

create or replace function public.is_owner()
returns boolean
language sql
stable
as $$
  select coalesce((select auth.jwt() ->> 'email') = 'claudiasubair5@gmail.com', false)
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'dentists', 'assistants', 'custom_days', 'shifts', 'incidents', 'rest_days',
    'holidays', 'week_people', 'frozen_days', 'app_patches', 'settings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('drop policy if exists "owner full access" on public.%I', t);
    execute format(
      'create policy "owner full access" on public.%I for all to authenticated using (public.is_owner()) with check (public.is_owner())',
      t
    );
  end loop;
end $$;
