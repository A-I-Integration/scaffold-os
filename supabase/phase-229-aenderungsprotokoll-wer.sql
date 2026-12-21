-- ============================================================
-- SCAFFOLD OS – Phase 229: Änderungsprotokoll mit Person und Angeboten
--
-- Phase 223 protokolliert Änderungen an Kunden, Rechnungen, Projekten, Zugängen
-- und Mitarbeitern per Trigger (nur Feldnamen, keine Inhalte). Zwei Lücken:
-- 1. Die meisten Schreibzugriffe laufen über den Service-Schlüssel des Servers.
--    Dort ist auth.uid() leer, also fehlte die Person. Der Server schickt jetzt den
--    Kopf "x-app-user" (Nutzer-ID aus der Sitzung) mit; die Funktion aenderung_wer()
--    nimmt auth.uid() und sonst diesen Kopf.
-- 2. Angebote (freie_angebote, fremd_angebote) waren nicht protokolliert.
-- Gespeichert werden weiterhin NUR Feldnamen, keine Inhalte.
-- Mehrfach ausführbar. Löscht und verändert keine bestehenden Daten.
-- ============================================================

create or replace function public.aenderung_wer()
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  h text;
begin
  if auth.uid() is not null then return auth.uid(); end if;
  begin
    h := (current_setting('request.headers', true)::json) ->> 'x-app-user';
    if h is not null and h ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return h::uuid;
    end if;
  exception when others then
    null;
  end;
  return null;
end;
$$;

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
begin
  begin
    if tg_op = 'INSERT' then
      neu_json := to_jsonb(new);
      insert into public.aenderungsprotokoll (user_id, tabelle, aktion, datensatz_id)
        values (public.aenderung_wer(), tg_table_name, 'angelegt', neu_json ->> 'id');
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
        insert into public.aenderungsprotokoll (user_id, tabelle, aktion, datensatz_id, felder)
          values (public.aenderung_wer(), tg_table_name, 'geaendert', neu_json ->> 'id', geaendert);
      end if;
      return new;
    elsif tg_op = 'DELETE' then
      alt_json := to_jsonb(old);
      insert into public.aenderungsprotokoll (user_id, tabelle, aktion, datensatz_id)
        values (public.aenderung_wer(), tg_table_name, 'geloescht', alt_json ->> 'id');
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

do $$
declare
  t text;
begin
  foreach t in array array['customers', 'invoices', 'profiles', 'projects', 'employees', 'freie_angebote', 'fremd_angebote'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists protokoll_%1$s on public.%1$I', t);
      execute format(
        'create trigger protokoll_%1$s after insert or update or delete on public.%1$I for each row execute function public.protokolliere_aenderung()',
        t
      );
    end if;
  end loop;
end $$;

-- Kontrollabfrage (muss 7 liefern, wenn alle Tabellen existieren):
--   select count(*) from pg_trigger where tgname like 'protokoll\_%' and not tgisinternal;
