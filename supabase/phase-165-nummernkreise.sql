-- Phase 165: Nummernkreise (Rechnungen zuerst; Angebot, Auftragsbestätigung, Baustelle, Arbeitsauftrag kommen in Phase 166).
-- Rein additiv. Einmalig im Supabase Dashboard -> SQL Editor ausführen.
--
-- Ein Format je Kategorie: Präfix (z. B. „RE"), optional Jahr, laufende Nummer mit fester Stellenzahl (Nullen führend).
-- Beim ersten Öffnen der Einstellungen schlägt das System den aktuellen Stand aus bestehenden Rechnungen vor – das Übernehmen
-- entscheidet die Oberfläche (keine Automatik ohne Klick).

create table if not exists public.number_series (
  category text primary key,
  praefix text not null default '',
  mit_jahr boolean not null default true,
  stellen integer not null default 4 check (stellen between 1 and 8),
  trennzeichen text not null default '-' check (char_length(trennzeichen) between 0 and 2),
  jaehrlich_zuruecksetzen boolean not null default true,
  letzte_nummer integer not null default 0 check (letzte_nummer >= 0),
  letztes_jahr integer,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- Standardbelegungen (idempotent): Rechnung, Angebot, Auftragsbestätigung, Baustelle, Arbeitsauftrag.
insert into public.number_series (category, praefix, mit_jahr, stellen, jaehrlich_zuruecksetzen)
values
  ('invoice', 'RE', true, 4, true),
  ('offer', 'AN', true, 4, true),
  ('order_confirm', 'AB', true, 4, true),
  ('project', 'BV', true, 4, true),
  ('work_order', 'AR', true, 4, true)
on conflict (category) do nothing;

-- Nächste Nummer: hebt den Zähler atomar an und gibt die fertige Nummer zurück. Kein Schreibzugriff ohne Rolle.
create or replace function public.next_number(p_category text) returns text
language plpgsql security definer set search_path = public as $$
declare
  s public.number_series%rowtype;
  y int := extract(year from (now() at time zone 'Europe/Berlin'))::int;
  n int;
  jahr_teil text := '';
  bezeichner text;
begin
  select * into s from public.number_series where category = p_category for update;
  if not found then raise exception 'Unbekannter Nummernkreis: %', p_category; end if;
  if s.jaehrlich_zuruecksetzen and (s.letztes_jahr is null or s.letztes_jahr <> y) then
    s.letzte_nummer := 0; s.letztes_jahr := y;
  elsif s.letztes_jahr is null then
    s.letztes_jahr := y;
  end if;
  n := s.letzte_nummer + 1;
  if s.mit_jahr then jahr_teil := s.trennzeichen || y::text; end if;
  bezeichner := s.praefix || jahr_teil || s.trennzeichen || lpad(n::text, s.stellen, '0');
  update public.number_series set letzte_nummer = n, letztes_jahr = s.letztes_jahr, updated_at = now() where category = p_category;
  return bezeichner;
end $$;

-- Aufruf nur vom Server (Service-Rolle)
revoke all on function public.next_number(text) from public;
grant execute on function public.next_number(text) to service_role;

alter table public.number_series enable row level security;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-165-nummernkreise', 'Nummernkreise: number_series, next_number (Rechnung zuerst)')
on conflict (name) do nothing;

select category, praefix, mit_jahr, stellen, jaehrlich_zuruecksetzen, letzte_nummer, letztes_jahr from public.number_series;
