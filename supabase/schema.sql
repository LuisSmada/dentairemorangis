-- À exécuter dans Supabase : SQL Editor, avant d'importer les CSV.
-- Les identifiants sont en texte car ils viennent de l'application.

create table public.dentists (
  id text primary key,
  name text not null,
  color text not null,
  position integer not null default 0
);

create table public.assistants (
  id text primary key,
  name text not null,
  color text,
  role text check (role in ('assistant', 'secretary')),
  assistant_specialty text check (assistant_specialty in ('general', 'referente', 'alternance')),
  school_days smallint[],
  contract_type text not null,
  hire_date date,
  contract_start date,
  contract_end date,
  weekly_hours numeric not null,
  navigo_pass boolean not null default false,
  notes text not null default '',
  position integer not null default 0
);

-- "id" est une clé unique (identifiant d'origine + jour) : l'application réutilise
-- le même identifiant d'origine ("shift_id") pour un créneau copié sur plusieurs jours.
create table public.shifts (
  id text primary key,
  shift_id text not null,
  weekday smallint check (weekday between 0 and 6),
  shift_date date,
  assistant_id text not null references public.assistants (id) on delete cascade,
  dentist_id text references public.dentists (id) on delete set null,
  start_time text not null,
  end_time text not null,
  break_min integer not null default 0,
  label text,
  school boolean not null default false,
  check ((weekday is null) <> (shift_date is null))
);

create table public.custom_days (day date primary key);

create table public.incidents (
  id text primary key,
  assistant_id text not null references public.assistants (id) on delete cascade,
  type text not null check (type in ('late', 'less', 'extra', 'recovered', 'vacation', 'child', 'unpaid', 'sick', 'absence')),
  start_date date not null,
  end_date date not null,
  minutes integer,
  absence_start_time text,
  absence_end_time text,
  note text not null default ''
);

create table public.rest_days (
  day date not null,
  assistant_id text not null references public.assistants (id) on delete cascade,
  primary key (day, assistant_id)
);

create table public.holidays (
  id text primary key,
  day date not null,
  name text not null
);

create table public.week_people (
  monday date not null,
  assistant_id text not null references public.assistants (id) on delete cascade,
  primary key (monday, assistant_id)
);

create table public.frozen_days (day date primary key);
create table public.app_patches (id text primary key);
create table public.settings (key text primary key, value text not null default '');

-- Données personnelles : tout est verrouillé tant qu'aucune politique d'accès n'est définie.
alter table public.dentists enable row level security;
alter table public.assistants enable row level security;
alter table public.shifts enable row level security;
alter table public.custom_days enable row level security;
alter table public.incidents enable row level security;
alter table public.rest_days enable row level security;
alter table public.holidays enable row level security;
alter table public.week_people enable row level security;
alter table public.frozen_days enable row level security;
alter table public.app_patches enable row level security;
alter table public.settings enable row level security;
