-- ============================================================
-- SCAFFOLD OS – Phase 223: Anmeldeschutz und Änderungsprotokoll
--
-- 1. anmeldeprotokoll: wer hat sich wann angemeldet, mit welchem
--    Ergebnis (erfolg, fehler, gesperrt). Grundlage für die Sperre
--    nach mehreren Fehlversuchen (/api/auth/anmelden).
--    Die E-Mail-Adresse wird nur als Hash gespeichert.
-- 2. aenderungsprotokoll: wer hat wann welchen wichtigen Datensatz
--    angelegt, geändert oder gelöscht. Gespeichert werden NUR die
--    Namen der geänderten Felder, keine Inhalte.
--
-- Beides ist nur für Admins lesbar. Geschrieben wird das
-- Anmeldeprotokoll vom Server (Service-Schlüssel), das
-- Änderungsprotokoll von Datenbank-Triggern.
-- Mehrfach ausführbar. Löscht und verändert keine bestehenden Daten.
-- ============================================================

create table if not exists public.anmeldeprotokoll (
  id          bigserial primary key,
  zeit        timestamptz not null default now(),
  user_id     uuid,
  email_hash  text,
  ereignis    text not null check (ereignis in ('erfolg', 'fehler', 'gesperrt')),
  ip          text,
  user_agent  text
);

create index if not exists anmeldeprotokoll_email_zeit_idx on public.anmeldeprotokoll (email_hash, zeit desc);
create index if not exists anmeldeprotokoll_ip_zeit_idx    on public.anmeldeprotokoll (ip, zeit desc);

alter table public.anmeldeprotokoll enable row level security;

drop policy if exists anmeldeprotokoll_admin_lesen on public.anmeldeprotokoll;
create policy anmeldeprotokoll_admin_lesen on public.anmeldeprotokoll
  for select using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

create table if not exists public.aenderungsprotokoll (
  id           bigserial primary key,
  zeit         timestamptz not null default now(),
  user_id      uuid default auth.uid(),
  tabelle      text not null,
  aktion       text not null check (aktion in ('angelegt', 'geaendert', 'geloescht')),
  datensatz_id text,
  felder       text[]
);

create index if not exists aenderungsprotokoll_tabelle_zeit_idx on public.aenderungsprotokoll (tabelle, zeit desc);
create index if not exists aenderungsprotokoll_datensatz_idx    on public.aenderungsprotokoll (datensatz_id);

alter table public.aenderungsprotokoll enable row level security;

drop policy if exists aenderungsprotokoll_admin_lesen on public.aenderungsprotokoll;
create policy aenderungsprotokoll_admin_lesen on public.aenderungsprotokoll
  for select using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- Trigger-Funktion: darf das eigentliche Speichern nie verhindern.
create or replace function public.protokolliere_aenderung()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  neu_json  jsonb;
  alt_json  jsonb;
  geaendert text[];
  satz_id   text;
begin
  begin
    if tg_op = 'INSERT' then
      neu_json := to_jsonb(new);
      insert into public.aenderungsprotokoll (tabelle, aktion, datensatz_id)
        values (tg_table_name, 'angelegt', neu_json ->> 'id');
      return new;
    elsif tg_op = 'UPDATE' then
      neu_json := to_jsonb(new);
      alt_json := to_jsonb(old);
      select coalesce(array_agg(k order by k), '{}')
        into geaendert
        from jsonb_object_keys(neu_json) as k
        where neu_json -> k is distinct from alt_json -> k
          and k not in ('updated_at', 'geaendert_am');
      if array_length(geaendert, 1) is not null then
        insert into public.aenderungsprotokoll (tabelle, aktion, datensatz_id, felder)
          values (tg_table_name, 'geaendert', neu_json ->> 'id', geaendert);
      end if;
      return new;
    elsif tg_op = 'DELETE' then
      alt_json := to_jsonb(old);
      insert into public.aenderungsprotokoll (tabelle, aktion, datensatz_id)
        values (tg_table_name, 'geloescht', alt_json ->> 'id');
      return old;
    end if;
  exception when others then
    -- Protokoll darf nie das Speichern blockieren.
    null;
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- Trigger auf die wichtigen Tabellen (nur wenn die Tabelle existiert).
do $$
declare
  t text;
begin
  foreach t in array array['customers', 'invoices', 'profiles', 'projects', 'employees'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists protokoll_%1$s on public.%1$I', t);
      execute format(
        'create trigger protokoll_%1$s after insert or update or delete on public.%1$I for each row execute function public.protokolliere_aenderung()',
        t
      );
    end if;
  end loop;
end $$;

-- Kontrollabfrage (muss 2 liefern):
--   select count(*) from information_schema.tables
--   where table_schema = 'public' and table_name in ('anmeldeprotokoll', 'aenderungsprotokoll');
