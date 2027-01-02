-- ============================================================
-- SCAFFOLD OS – KUNDEN-SCHEMA (PRODUKTIV)
-- ============================================================
-- Echtes Schema, exportiert aus der Master-Instanz (pg_dump
-- --schema-only --no-owner --no-privileges --schema=public) und bereinigt
-- mit scripts/kunden-schema-bereinigen.mjs (Stand 2026-12-28):
--   * Supabase-Interna (auth, storage-Tabellen, realtime, vault,
--     extensions) nicht enthalten – bringt jede neue Instanz selbst mit
--   * Master-Tabellen (tenants, subscriptions) entfernt – die
--     gehoeren NUR in die Master-Datenbank
--   * Storage-Policies + Bucket project-media angehaengt
-- Idempotent gedacht: auf frischer Instanz einmal ausfuehren.
-- ============================================================


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';

--
-- Name: abrechnung_historie_unveraenderbar(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.abrechnung_historie_unveraenderbar() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN RAISE EXCEPTION 'abrechnung_historie ist nur zum Anhängen da'; END; $$;

--
-- Name: aenderung_wer(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.aenderung_wer() RETURNS uuid
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $_$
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
$_$;

--
-- Name: altfeld_anpassen(uuid, uuid, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.altfeld_anpassen(p_inventory uuid, p_lagerort uuid, p_zustand text, p_delta integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  v_typ text;
  v_projekt uuid;
  v_spalte text;
  r record;
  v_rest integer;
  v_abzug integer;
begin
  if p_delta = 0 then return; end if;
  select typ, project_id into v_typ, v_projekt from public.lagerorte where id = p_lagerort;

  if v_typ in ('standort', 'lagerbereich', 'lagerplatz') and p_zustand = 'frei' then
    update public.inventory set quantity = greatest(0, quantity + p_delta) where id = p_inventory;
    return;
  end if;

  if v_typ = 'baustelle' and p_zustand in ('frei', 'reserviert') then
    v_spalte := case when p_zustand = 'frei' then 'quantity' else 'reserved_quantity' end;
    if p_delta > 0 then
      select id into r from public.site_stock where inventory_id = p_inventory and project_id = v_projekt order by created_at nulls last, id limit 1;
      if r.id is null then
        insert into public.site_stock (inventory_id, project_id, quantity, reserved_quantity)
        values (p_inventory, v_projekt, case when v_spalte = 'quantity' then p_delta else 0 end, case when v_spalte = 'reserved_quantity' then p_delta else 0 end);
      else
        execute format('update public.site_stock set %I = %I + $1 where id = $2', v_spalte, v_spalte) using p_delta, r.id;
      end if;
    else
      v_rest := -p_delta;
      for r in select id from public.site_stock where inventory_id = p_inventory and project_id = v_projekt order by created_at nulls last, id loop
        exit when v_rest <= 0;
        execute format('select least(%I, $1) from public.site_stock where id = $2', v_spalte) into v_abzug using v_rest, r.id;
        v_abzug := greatest(coalesce(v_abzug, 0), 0);
        if v_abzug > 0 then
          execute format('update public.site_stock set %I = %I - $1 where id = $2', v_spalte, v_spalte) using v_abzug, r.id;
          v_rest := v_rest - v_abzug;
        end if;
      end loop;
    end if;
  end if;
end $_$;

--
-- Name: aufmass_zuordnen(uuid, text, text, jsonb, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.aufmass_zuordnen(p_project uuid, p_za_id text, p_aktion text, p_erwartet jsonb DEFAULT NULL::jsonb, p_token text DEFAULT NULL::text, p_invoice_id text DEFAULT NULL::text, p_invoice_number text DEFAULT NULL::text, p_neu_invoice_id text DEFAULT NULL::text, p_heute text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql
    AS $$
declare
  d jsonb; arr jsonb; el jsonb; idx integer; n integer; ziel text;
begin
  select data into d from public.projects where id = p_project for update;
  if not found then return 'projekt_fehlt'; end if;
  arr := coalesce(d -> 'zwischenaufmasse', '[]'::jsonb);
  if jsonb_typeof(arr) <> 'array' then return 'nicht_gefunden'; end if;

  if p_aktion in ('freigeben_rechnung', 'ersetzen') then
    select (o - 1)::int, e into idx, el from jsonb_array_elements(arr) with ordinality as t(e, o) where e ->> 'rechnungId' = p_invoice_id limit 1;
  else
    select (o - 1)::int, e into idx, el from jsonb_array_elements(arr) with ordinality as t(e, o) where e ->> 'id' = p_za_id limit 1;
  end if;
  if el is null then return 'nicht_gefunden'; end if;

  if p_aktion in ('abschliessen', 'ersetzen') then
    ziel := case when p_aktion = 'abschliessen' then p_invoice_id else p_neu_invoice_id end;
    if ziel is null or not exists (select 1 from public.invoices where id::text = ziel and project_id = p_project) then return 'rechnung_ungueltig'; end if;
    if exists (select 1 from jsonb_array_elements(arr) x where x ->> 'rechnungId' = ziel)
       or exists (select 1 from jsonb_array_elements(coalesce(d -> 'vorhaltePerioden', '[]'::jsonb)) x where x ->> 'rechnungId' = ziel) then
      return 'rechnung_doppelt';
    end if;
  end if;

  if p_aktion = 'reservieren' then
    if el ? 'rechnungId' then return 'bereits_abgerechnet'; end if;
    if el ? 'reserviertAm' and (el ->> 'reserviertAm')::timestamptz > now() - interval '15 minutes' then return 'reserviert'; end if;
    if (el - 'reserviertAm' - 'reserviertToken') is distinct from p_erwartet then return 'geaendert'; end if;
    el := el || jsonb_build_object('reserviertAm', to_jsonb(now()), 'reserviertToken', p_token);
  elsif p_aktion = 'abschliessen' then
    if el ->> 'reserviertToken' is distinct from p_token then return 'keine_reservierung'; end if;
    el := (el - 'reserviertAm' - 'reserviertToken') || jsonb_build_object('rechnungId', p_invoice_id, 'rechnungNr', coalesce(p_invoice_number, ''), 'abgerechnetAm', p_heute);
  elsif p_aktion = 'freigeben' then
    if el ->> 'reserviertToken' is distinct from p_token then return 'keine_reservierung'; end if;
    el := el - 'reserviertAm' - 'reserviertToken';
  elsif p_aktion = 'freigeben_rechnung' then
    el := el - 'rechnungId' - 'rechnungNr' - 'abgerechnetAm';
  elsif p_aktion = 'ersetzen' then
    el := el || jsonb_build_object('rechnungId', p_neu_invoice_id, 'rechnungNr', coalesce(p_invoice_number, ''));
  else
    return 'aktion_unbekannt';
  end if;

  update public.projects
     set data = jsonb_set(d, array['zwischenaufmasse', idx::text], el, false), aufmass_version = aufmass_version + 1
   where id = p_project;
  get diagnostics n = row_count;
  return case when n = 1 then 'ok' else 'fehler' end;
end;
$$;

--
-- Name: beleg_unveraenderlich(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.beleg_unveraenderlich() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  raise exception 'Materialbelege sind unveränderlich. Fehlbuchungen werden storniert (storniere_beleg), nicht geändert oder gelöscht.';
end $$;

--
-- Name: besucher_statistik(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.besucher_statistik(p_tage integer DEFAULT 30) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
  WITH grenze AS (
    SELECT ((now() AT TIME ZONE 'Europe/Berlin')::date - (GREATEST(p_tage, 1) - 1)) AS ab
  ),
  b AS (
    SELECT * FROM besuche, grenze WHERE besuche.tag >= grenze.ab
  )
  SELECT jsonb_build_object(
    'tage', COALESCE((
      SELECT jsonb_agg(t ORDER BY t.tag)
      FROM (
        SELECT tag, count(*) AS aufrufe, count(DISTINCT besucher) AS besucher
        FROM b GROUP BY tag
      ) t
    ), '[]'::jsonb),
    'seiten', COALESCE((
      SELECT jsonb_agg(s ORDER BY s.aufrufe DESC)
      FROM (
        SELECT pfad, count(*) AS aufrufe
        FROM b GROUP BY pfad ORDER BY count(*) DESC LIMIT 15
      ) s
    ), '[]'::jsonb),
    'quellen', COALESCE((
      SELECT jsonb_agg(q ORDER BY q.aufrufe DESC)
      FROM (
        SELECT COALESCE(quelle, 'Direkt / unbekannt') AS quelle, count(*) AS aufrufe
        FROM b GROUP BY 1 ORDER BY count(*) DESC LIMIT 15
      ) q
    ), '[]'::jsonb),
    'geraete', COALESCE((
      SELECT jsonb_agg(g ORDER BY g.aufrufe DESC)
      FROM (
        SELECT COALESCE(geraet, 'unbekannt') AS geraet, count(*) AS aufrufe
        FROM b GROUP BY 1
      ) g
    ), '[]'::jsonb)
  );
$$;

--
-- Name: buche_beleg(text, jsonb, uuid, uuid, text, text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.buche_beleg(p_bewegungsart text, p_positionen jsonb, p_user uuid DEFAULT NULL::uuid, p_project uuid DEFAULT NULL::uuid, p_bemerkung text DEFAULT NULL::text, p_referenz_typ text DEFAULT NULL::text, p_referenz_id uuid DEFAULT NULL::uuid, p_storno_von uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_art public.bewegungsarten%rowtype;
  v_beleg uuid;
  v_nr text;
  p record;
  v_menge integer;
  v_haben integer;
begin
  select * into v_art from public.bewegungsarten where code = p_bewegungsart and aktiv;
  if not found then raise exception 'Unbekannte Bewegungsart: %', p_bewegungsart; end if;
  if v_art.nur_intern and p_storno_von is null then raise exception 'Die Bewegungsart % ist nur über storniere_beleg() möglich.', p_bewegungsart; end if;
  if p_positionen is null or jsonb_typeof(p_positionen) <> 'array' or jsonb_array_length(p_positionen) = 0 then
    raise exception 'Ein Beleg braucht mindestens eine Position.';
  end if;

  -- Positionen prüfen und in eine Arbeitstabelle legen
  create temporary table if not exists _pos (
    nr integer, inventory_id uuid, menge integer, von_lagerort uuid, von_zustand text, nach_lagerort uuid, nach_zustand text, bemerkung text
  ) on commit drop;
  delete from _pos where true;
  insert into _pos
  select ordinality::integer,
         (e->>'inventory_id')::uuid, (e->>'menge')::integer,
         nullif(e->>'von_lagerort', '')::uuid, case when nullif(e->>'von_lagerort', '') is null then null else coalesce(nullif(e->>'von_zustand', ''), 'frei') end,
         nullif(e->>'nach_lagerort', '')::uuid, case when nullif(e->>'nach_lagerort', '') is null then null else coalesce(nullif(e->>'nach_zustand', ''), 'frei') end,
         e->>'bemerkung'
  from jsonb_array_elements(p_positionen) with ordinality as t(e, ordinality);

  for p in select * from _pos order by nr loop
    if p.inventory_id is null or p.menge is null or p.menge <= 0 then
      raise exception 'Position %: Artikel und eine Menge größer 0 sind Pflicht.', p.nr;
    end if;
    if v_art.braucht_von and p.von_lagerort is null then raise exception 'Position %: Quell-Lagerort fehlt.', p.nr; end if;
    if not v_art.braucht_von and p.von_lagerort is not null then raise exception 'Position %: % hat keinen Quell-Lagerort.', p.nr, v_art.name; end if;
    if v_art.braucht_nach and p.nach_lagerort is null then raise exception 'Position %: Ziel-Lagerort fehlt.', p.nr; end if;
    if not v_art.braucht_nach and p.nach_lagerort is not null then raise exception 'Position %: % hat keinen Ziel-Lagerort.', p.nr, v_art.name; end if;
    if v_art.lagerort_regel = 'gleich' and p.von_lagerort is distinct from p.nach_lagerort then raise exception 'Position %: Quelle und Ziel müssen derselbe Lagerort sein.', p.nr; end if;
    if v_art.lagerort_regel = 'verschieden' and p.von_lagerort = p.nach_lagerort then raise exception 'Position %: Quelle und Ziel müssen verschiedene Lagerorte sein.', p.nr; end if;
    if v_art.zustand_regel = 'gleich' and p.von_zustand is distinct from p.nach_zustand then raise exception 'Position %: Der Zustand darf sich bei % nicht ändern.', p.nr, v_art.name; end if;
    if v_art.zustand_regel = 'verschieden' and p.von_zustand = p.nach_zustand then raise exception 'Position %: Der Zustand muss sich ändern.', p.nr; end if;
    if p.von_lagerort is not null and not exists (select 1 from public.lagerorte where id = p.von_lagerort and aktiv) then raise exception 'Position %: Quell-Lagerort unbekannt oder gesperrt.', p.nr; end if;
    if p.nach_lagerort is not null and not exists (select 1 from public.lagerorte where id = p.nach_lagerort and aktiv) then raise exception 'Position %: Ziel-Lagerort unbekannt oder gesperrt.', p.nr; end if;
  end loop;

  v_nr := 'MB-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.materialbeleg_nr_seq')::text, 6, '0');
  insert into public.materialbelege (belegnummer, bewegungsart, gebucht_von, project_id, referenz_typ, referenz_id, bemerkung, storno_von)
  values (v_nr, p_bewegungsart, p_user, p_project, p_referenz_typ, p_referenz_id, p_bemerkung, p_storno_von)
  returning id into v_beleg;

  -- 1. Abgänge in fester Reihenfolge (verhindert Verklemmungen zwischen gleichzeitigen Buchungen)
  for p in select inventory_id, von_lagerort, von_zustand, sum(menge)::integer as menge from _pos
           where von_lagerort is not null group by 1, 2, 3 order by 1, 2, 3 loop
    select menge into v_haben from public.bestand
      where inventory_id = p.inventory_id and lagerort_id = p.von_lagerort and zustand = p.von_zustand for update;
    if v_haben is null or v_haben < p.menge then
      raise exception 'Nicht genug Bestand: Artikel %, Lagerort %, Zustand %: vorhanden %, benötigt %.',
        (select sku from public.inventory where id = p.inventory_id), (select schluessel from public.lagerorte where id = p.von_lagerort),
        p.von_zustand, coalesce(v_haben, 0), p.menge using errcode = 'check_violation';
    end if;
    update public.bestand set menge = menge - p.menge, updated_at = now()
      where inventory_id = p.inventory_id and lagerort_id = p.von_lagerort and zustand = p.von_zustand;
  end loop;

  -- 2. Zugänge
  for p in select inventory_id, nach_lagerort, nach_zustand, sum(menge)::integer as menge from _pos
           where nach_lagerort is not null group by 1, 2, 3 order by 1, 2, 3 loop
    insert into public.bestand (inventory_id, lagerort_id, zustand, menge)
    values (p.inventory_id, p.nach_lagerort, p.nach_zustand, p.menge)
    on conflict (inventory_id, lagerort_id, zustand) do update set menge = public.bestand.menge + excluded.menge, updated_at = now();
  end loop;

  insert into public.materialbeleg_positionen (beleg_id, inventory_id, menge, von_lagerort, von_zustand, nach_lagerort, nach_zustand, bemerkung)
  select v_beleg, inventory_id, menge, von_lagerort, von_zustand, nach_lagerort, nach_zustand, bemerkung from _pos order by nr;

  return v_beleg;
end $$;

--
-- Name: buche_lager(text, jsonb, uuid, uuid, text, text, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.buche_lager(p_bewegungsart text, p_positionen jsonb, p_user uuid DEFAULT NULL::uuid, p_project uuid DEFAULT NULL::uuid, p_bemerkung text DEFAULT NULL::text, p_referenz_typ text DEFAULT NULL::text, p_referenz_id uuid DEFAULT NULL::uuid, p_storno_von uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_beleg uuid;
  r record;
begin
  v_beleg := public.buche_beleg(p_bewegungsart, p_positionen, p_user, p_project, p_bemerkung, p_referenz_typ, p_referenz_id, p_storno_von);
  perform set_config('lager.sync', '1', true);
  for r in select inventory_id, von_lagerort, von_zustand, nach_lagerort, nach_zustand, menge
           from public.materialbeleg_positionen where beleg_id = v_beleg order by inventory_id, id loop
    if r.von_lagerort is not null then perform public.altfeld_anpassen(r.inventory_id, r.von_lagerort, r.von_zustand, -r.menge); end if;
    if r.nach_lagerort is not null then perform public.altfeld_anpassen(r.inventory_id, r.nach_lagerort, r.nach_zustand, r.menge); end if;
  end loop;
  perform set_config('lager.sync', '', true);
  return v_beleg;
end $$;

--
-- Name: buchhaltung_pruefe_buchung(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.buchhaltung_pruefe_buchung() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE s bigint; h bigint;
BEGIN
  SELECT COALESCE(SUM((p->>'betragCent')::bigint) FILTER (WHERE p->>'seite' = 'S'), 0),
         COALESCE(SUM((p->>'betragCent')::bigint) FILTER (WHERE p->>'seite' = 'H'), 0)
    INTO s, h FROM jsonb_array_elements(NEW.positionen) p;
  IF s <> h OR s = 0 THEN RAISE EXCEPTION 'Buchung nicht ausgeglichen (Soll %, Haben % Cent)', s, h; END IF;
  RETURN NEW;
END $$;

--
-- Name: buchhaltung_unveraenderlich(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.buchhaltung_unveraenderlich() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN RAISE EXCEPTION 'Gebuchte Buchungen sind unveränderlich – bitte stornieren und neu buchen.'; END $$;

--
-- Name: cad_projekt_loeschen_pruefen(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_projekt_loeschen_pruefen() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if old.projektnummer_gesperrt_am is not null then
    raise exception 'projekt_gesperrt_loeschen: Die Projektnummer wurde extern verwendet. Das Projekt kann nicht gelöscht werden, bitte archivieren.' using errcode = 'P0001';
  end if;
  return old;
end $$;

--
-- Name: cad_projektnummer_extern_verwenden(uuid, text, text, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_projektnummer_extern_verwenden(p_project_id uuid, p_typ text, p_dokument_id text, p_user uuid, p_projektnummer text) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
declare r record; v_id uuid; v_anzahl integer; v_nr text := btrim(coalesce(p_projektnummer, ''));
begin
  if v_nr = '' then return null; end if;
  select id, projektnummer, projektnummer_gesperrt_am into r from public.cad_projekte where project_id = p_project_id and projektnummer = v_nr for update;
  if not found then
    select count(*) into v_anzahl from public.cad_projekte where project_id = p_project_id;
    if v_anzahl > 0 then
      raise exception 'projektnummer_abweichend: Die Projektnummer im Dokument stimmt nicht mehr mit dem Projekt überein.' using errcode = 'P0001';
    end if;
    return null;
  end if;
  if r.projektnummer_gesperrt_am is null then
    update public.cad_projekte set projektnummer_gesperrt_am = now() where id = r.id;
    insert into public.cad_projektnummer_log (cad_projekt_id, art, alt, neu, geaendert_von) values (r.id, 'sperre', r.projektnummer, r.projektnummer, p_user);
  end if;
  insert into public.cad_projektnummer_verwendung (cad_projekt_id, projektnummer, dokumenttyp, dokument_id, verwendet_von, ereignis)
    values (r.id, r.projektnummer, p_typ, p_dokument_id, p_user, 'verwendung') returning id into v_id;
  return v_id;
end $$;

--
-- Name: cad_projektnummer_korrigieren(uuid, text, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_projektnummer_korrigieren(p_cad_projekt_id uuid, p_neu text, p_grund text, p_user uuid) RETURNS text
    LANGUAGE plpgsql
    AS $$
declare r record;
begin
  if p_grund is null or char_length(btrim(p_grund)) < 10 then
    raise exception 'grund_fehlt: Bitte eine Begründung mit mindestens 10 Zeichen angeben.' using errcode = 'P0001';
  end if;
  select id, projektnummer, projektnummer_gesperrt_am into r from public.cad_projekte where id = p_cad_projekt_id for update;
  if not found then raise exception 'nicht_gefunden: Projekt nicht gefunden.' using errcode = 'P0001'; end if;
  if r.projektnummer_gesperrt_am is null then raise exception 'nicht_gesperrt: Die Projektnummer ist nicht gesperrt und kann normal geändert werden.' using errcode = 'P0001'; end if;
  perform set_config('scaffold.projektnummer_korrektur', 'ja', true);
  update public.cad_projekte set projektnummer = btrim(p_neu), geaendert_von = p_user, updated_at = now() where id = p_cad_projekt_id;
  insert into public.cad_projektnummer_log (cad_projekt_id, art, alt, neu, grund, geaendert_von) values (p_cad_projekt_id, 'korrektur', r.projektnummer, btrim(p_neu), btrim(p_grund), p_user);
  perform set_config('scaffold.projektnummer_korrektur', '', true);
  return btrim(p_neu);
end $$;

--
-- Name: cad_projektnummer_protokoll(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_projektnummer_protokoll() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if old.projektnummer is distinct from new.projektnummer and coalesce(current_setting('scaffold.projektnummer_korrektur', true), '') <> 'ja' then
    insert into public.cad_projektnummer_log (cad_projekt_id, art, alt, neu, geaendert_von) values (new.id, 'aenderung', old.projektnummer, new.projektnummer, new.geaendert_von);
  end if;
  return new;
end $$;

--
-- Name: cad_projektnummer_sperre_pruefen(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_projektnummer_sperre_pruefen() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if old.projektnummer_gesperrt_am is not null and new.projektnummer_gesperrt_am is distinct from old.projektnummer_gesperrt_am then
    raise exception 'sperre_nicht_aufhebbar: Die Sperre der Projektnummer kann nicht aufgehoben werden.' using errcode = 'P0001';
  end if;
  if old.projektnummer_gesperrt_am is not null and new.projektnummer is distinct from old.projektnummer
     and coalesce(current_setting('scaffold.projektnummer_korrektur', true), '') <> 'ja' then
    raise exception 'projektnummer_gesperrt: Die Projektnummer wurde bereits in einem externen Dokument verwendet.' using errcode = 'P0001';
  end if;
  return new;
end $$;

--
-- Name: cad_projektnummer_vergeben(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_projektnummer_vergeben() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if new.projektnummer is null or btrim(new.projektnummer) = '' then
    new.projektnummer := 'CAD-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.cad_projektnummer_seq')::text, 4, '0');
  end if;
  return new;
end $$;

--
-- Name: cad_projektnummer_versand_fehlgeschlagen(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_projektnummer_versand_fehlgeschlagen(p_ereignis_id uuid, p_fehler text) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
declare r record; v_id uuid;
begin
  select * into r from public.cad_projektnummer_verwendung where id = p_ereignis_id and ereignis = 'verwendung';
  if not found then return null; end if;
  insert into public.cad_projektnummer_verwendung (cad_projekt_id, projektnummer, dokumenttyp, dokument_id, verwendet_von, ereignis, bezug_id, fehler)
    values (r.cad_projekt_id, r.projektnummer, r.dokumenttyp, r.dokument_id, r.verwendet_von, 'versand_fehlgeschlagen', r.id, left(coalesce(p_fehler, 'unbekannt'), 500))
    returning id into v_id;
  return v_id;
end $$;

--
-- Name: cad_protokoll_unveraenderbar(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_protokoll_unveraenderbar() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  raise exception 'protokoll_unveraenderbar: % auf % ist nicht erlaubt', tg_op, tg_table_name using errcode = 'P0001';
end $$;

--
-- Name: cad_verknuepfung_protokollieren(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cad_verknuepfung_protokollieren() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if tg_op = 'INSERT' then
    if new.project_id is not null then
      insert into public.cad_projekt_verknuepfung_log (cad_projekt_id, alt_project_id, neu_project_id, geaendert_von) values (new.id, null, new.project_id, new.geaendert_von);
    end if;
  elsif new.project_id is distinct from old.project_id then
    insert into public.cad_projekt_verknuepfung_log (cad_projekt_id, alt_project_id, neu_project_id, geaendert_von) values (new.id, old.project_id, new.project_id, new.geaendert_von);
  end if;
  return new;
end $$;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    invoice_number text NOT NULL,
    project_id uuid,
    customer_name text NOT NULL,
    customer_address text,
    positions jsonb DEFAULT '[]'::jsonb NOT NULL,
    net_amount numeric(12,2) DEFAULT 0 NOT NULL,
    tax_rate numeric(5,2) DEFAULT 19 NOT NULL,
    tax_amount numeric(12,2) DEFAULT 0 NOT NULL,
    gross_amount numeric(12,2) DEFAULT 0 NOT NULL,
    status text DEFAULT 'offen'::text NOT NULL,
    invoice_date date DEFAULT CURRENT_DATE NOT NULL,
    due_date date,
    notes text,
    company_snapshot jsonb,
    reminder_level integer DEFAULT 0 NOT NULL,
    invoice_type text DEFAULT 'standard'::text NOT NULL,
    reference_invoice_number text,
    customer_id uuid,
    paid_amount numeric(12,2) DEFAULT 0 NOT NULL,
    geruest_nr text,
    leistungsdatum date,
    pruef_status text,
    geprueft_von text,
    geprueft_am timestamp with time zone,
    importiert boolean DEFAULT false NOT NULL,
    mahnung_pausiert boolean DEFAULT false NOT NULL,
    mahnung_pause_grund text,
    erinnerung_am date,
    steuerfall text,
    customer_privat boolean DEFAULT false NOT NULL,
    customer_ust_id text,
    leitweg_id text,
    grundstuecksbezug boolean DEFAULT true NOT NULL,
    bauabschnitt text,
    leistung_von date,
    CONSTRAINT invoices_invoice_type_check CHECK ((invoice_type = ANY (ARRAY['standard'::text, 'abschlag'::text, 'schluss'::text, 'gutschrift'::text]))),
    CONSTRAINT invoices_pruef_status_check CHECK (((pruef_status IS NULL) OR (pruef_status = ANY (ARRAY['akzeptiert'::text, 'aenderung'::text, 'abgelehnt'::text])))),
    CONSTRAINT invoices_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'bezahlt'::text, 'ueberfaellig'::text, 'storniert'::text]))),
    CONSTRAINT invoices_steuerfall_check CHECK (((steuerfall IS NULL) OR (steuerfall = ANY (ARRAY['regel'::text, '13b'::text, 'kleinunternehmer'::text, 'lu_tva'::text, 'ig_lieferung'::text]))))
);

--
-- Name: COLUMN invoices.reference_invoice_number; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.reference_invoice_number IS 'Nur bei invoice_type = gutschrift: Rechnungsnummer, auf die sich die Gutschrift bezieht (informativ, keine FK).';

--
-- Name: COLUMN invoices.customer_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.customer_id IS 'Echte Verknüpfung zum Kundenstamm (direkt oder über das verknüpfte Projekt übernommen).';

--
-- Name: COLUMN invoices.paid_amount; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.paid_amount IS 'Bisher eingegangener Betrag (Summe aller Teilzahlungen). status bleibt "offen", solange paid_amount < gross_amount; "bezahlt" erst bei vollständigem Ausgleich.';

--
-- Name: create_invoice(text, uuid, uuid, text, text, jsonb, numeric, numeric, numeric, numeric, date, date, text, jsonb, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_invoice(p_prefix text, p_project_id uuid, p_customer_id uuid, p_customer_name text, p_customer_address text, p_positions jsonb, p_net_amount numeric, p_tax_rate numeric, p_tax_amount numeric, p_gross_amount numeric, p_invoice_date date, p_due_date date, p_notes text, p_company_snapshot jsonb, p_invoice_type text, p_reference_invoice_number text) RETURNS public.invoices
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_number text;
  v_row invoices;
BEGIN
  v_number := next_invoice_number(p_prefix);

  INSERT INTO invoices (
    invoice_number, project_id, customer_id, customer_name, customer_address,
    positions, net_amount, tax_rate, tax_amount, gross_amount, status,
    invoice_date, due_date, notes, company_snapshot, invoice_type,
    reference_invoice_number
  ) VALUES (
    v_number, p_project_id, p_customer_id, p_customer_name, p_customer_address,
    p_positions, p_net_amount, p_tax_rate, p_tax_amount, p_gross_amount, 'offen',
    p_invoice_date, p_due_date, p_notes, p_company_snapshot, p_invoice_type,
    p_reference_invoice_number
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

--
-- Name: create_invoice_as_new_version(uuid, text, uuid, uuid, text, text, jsonb, numeric, numeric, numeric, numeric, date, date, text, jsonb, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_invoice_as_new_version(p_old_invoice_id uuid, p_prefix text, p_project_id uuid, p_customer_id uuid, p_customer_name text, p_customer_address text, p_positions jsonb, p_net_amount numeric, p_tax_rate numeric, p_tax_amount numeric, p_gross_amount numeric, p_invoice_date date, p_due_date date, p_notes text, p_company_snapshot jsonb, p_invoice_type text, p_reference_invoice_number text) RETURNS public.invoices
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_old_status text;
  v_old_notes text;
  v_new_row invoices;
BEGIN
  SELECT status, notes INTO v_old_status, v_old_notes
  FROM invoices
  WHERE id = p_old_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Zu ersetzende Rechnung (id=%) wurde nicht gefunden.', p_old_invoice_id;
  END IF;

  IF v_old_status = 'storniert' THEN
    RAISE EXCEPTION 'Rechnung ist bereits storniert und kann nicht erneut ersetzt werden.';
  END IF;

  v_new_row := create_invoice(
    p_prefix, p_project_id, p_customer_id, p_customer_name, p_customer_address,
    p_positions, p_net_amount, p_tax_rate, p_tax_amount, p_gross_amount,
    p_invoice_date, p_due_date, p_notes, p_company_snapshot, p_invoice_type,
    p_reference_invoice_number
  );

  UPDATE invoices
  SET status = 'storniert',
      notes = trim(both E'\n' from
        coalesce(v_old_notes, '') || E'\n' ||
        'Ersetzt durch ' || v_new_row.invoice_number || ' am ' ||
        to_char(now(), 'DD.MM.YYYY') || '.'
      ),
      updated_at = now()
  WHERE id = p_old_invoice_id;

  RETURN v_new_row;
END;
$$;

--
-- Name: faktura_anlegen_idempotent(text, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_anlegen_idempotent(p_schluessel text, p_hash text, p_ziel text, p_args jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE z faktura_idempotenz%ROWTYPE; v_args text; v_json jsonb; v_id uuid;
BEGIN
  IF p_ziel NOT IN ('create_invoice', 'create_invoice_as_new_version', 'rechnung_anlegen_zugeordnet') THEN RAISE EXCEPTION 'ziel_ungueltig'; END IF;
  IF p_hash IS NULL OR p_hash = '' THEN RETURN jsonb_build_object('ok', false, 'code', 'HASH_FEHLT'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_schluessel, 0));
  SELECT * INTO z FROM faktura_idempotenz WHERE schluessel = p_schluessel FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO faktura_idempotenz (schluessel, art, nutzdaten_hash, lease_bis) VALUES (p_schluessel, 'rechnung_anlegen', p_hash, now() + interval '2 minutes');
    SELECT * INTO z FROM faktura_idempotenz WHERE schluessel = p_schluessel FOR UPDATE;
  END IF;
  IF z.herkunft IS NOT NULL OR z.nutzdaten_hash IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'ALTER_SCHLUESSEL', 'invoice_id', z.invoice_id); END IF;
  IF z.nutzdaten_hash <> p_hash THEN RETURN jsonb_build_object('ok', false, 'code', 'KEY_KONFLIKT'); END IF;
  IF z.invoice_id IS NOT NULL THEN
    SELECT to_jsonb(i) INTO v_json FROM invoices i WHERE i.id = z.invoice_id;
    IF v_json IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'GELOESCHT'); END IF;
    RETURN jsonb_build_object('ok', true, 'neu', false, 'invoice', v_json);
  END IF;

  SELECT string_agg(format('%I => %L', k, p_args ->> k), ', ') INTO v_args FROM jsonb_object_keys(p_args) AS k;
  EXECUTE format('SELECT to_jsonb(r) FROM public.%I(%s) AS r', p_ziel, v_args) INTO v_json;
  v_id := (v_json ->> 'id')::uuid;
  UPDATE faktura_idempotenz SET status = 'angelegt', invoice_id = v_id, aktualisiert_am = now() WHERE schluessel = p_schluessel;
  RETURN jsonb_build_object('ok', true, 'neu', true, 'invoice', v_json);
END; $$;

--
-- Name: faktura_gutschrift_trigger(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_gutschrift_trigger() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.invoice_type = 'gutschrift' THEN PERFORM faktura_status_abgleichen(OLD.reference_invoice_number); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.invoice_type = 'gutschrift'
     AND (TG_OP = 'INSERT' OR OLD.invoice_type IS DISTINCT FROM 'gutschrift' OR NEW.reference_invoice_number IS DISTINCT FROM OLD.reference_invoice_number) THEN
    PERFORM faktura_status_abgleichen(NEW.reference_invoice_number);
  END IF;
  RETURN NULL;
END; $$;

--
-- Name: faktura_gutschriften_summe(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_gutschriften_summe(p_nummer text) RETURNS numeric
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE(SUM(abs(gross_amount)), 0) FROM invoices
  WHERE invoice_type = 'gutschrift' AND status <> 'storniert' AND p_nummer IS NOT NULL AND reference_invoice_number = p_nummer;
$$;

--
-- Name: faktura_idempotenz_bereinigen(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_idempotenz_bereinigen(p_fertig_tage integer DEFAULT 90, p_leer_tage integer DEFAULT 7) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE a integer; b integer; c integer; d integer; e integer;
BEGIN
  p_fertig_tage := GREATEST(COALESCE(p_fertig_tage, 90), 1); p_leer_tage := GREATEST(COALESCE(p_leer_tage, 7), 1);
  DELETE FROM faktura_idempotenz WHERE status = 'fertig' AND herkunft IS NULL AND nutzdaten_hash IS NOT NULL AND aktualisiert_am < now() - make_interval(days => p_fertig_tage);
  GET DIAGNOSTICS a = ROW_COUNT;
  DELETE FROM faktura_idempotenz WHERE status = 'angelegt' AND herkunft IS NULL AND nutzdaten_hash IS NOT NULL AND aktualisiert_am < now() - make_interval(days => p_fertig_tage);
  GET DIAGNOSTICS b = ROW_COUNT;
  DELETE FROM faktura_idempotenz WHERE status = 'laeuft' AND invoice_id IS NULL AND herkunft IS NULL AND nutzdaten_hash IS NOT NULL
     AND COALESCE(lease_bis, aktualisiert_am) < now() AND aktualisiert_am < now() - make_interval(days => p_leer_tage);
  GET DIAGNOSTICS c = ROW_COUNT;
  DELETE FROM faktura_idempotenz z WHERE z.status = 'fertig' AND (z.herkunft IS NOT NULL OR z.nutzdaten_hash IS NULL) AND z.invoice_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM invoices i WHERE i.id = z.invoice_id) AND z.aktualisiert_am < now() - make_interval(days => p_fertig_tage);
  GET DIAGNOSTICS d = ROW_COUNT;
  SELECT count(*) INTO e FROM faktura_idempotenz WHERE herkunft IS NOT NULL OR nutzdaten_hash IS NULL;
  RETURN jsonb_build_object('fertig', a, 'angelegt', b, 'leer', c, 'altbestand_geprueft', d, 'altbestand_bleibt', e);
END; $$;

--
-- Name: faktura_idempotenz_ende(text, jsonb, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_idempotenz_ende(p_schluessel text, p_antwort jsonb, p_http_status integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF p_http_status BETWEEN 200 AND 299 THEN
    UPDATE faktura_idempotenz SET status = 'fertig', antwort = p_antwort, http_status = p_http_status, aktualisiert_am = now() WHERE schluessel = p_schluessel;
  ELSE
    DELETE FROM faktura_idempotenz WHERE schluessel = p_schluessel AND invoice_id IS NULL AND status = 'laeuft';
  END IF;
END; $$;

--
-- Name: faktura_idempotenz_start(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_idempotenz_start(p_schluessel text, p_art text, p_hash text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE z faktura_idempotenz%ROWTYPE; n integer;
BEGIN
  IF p_hash IS NULL OR p_hash = '' THEN RETURN jsonb_build_object('zustand', 'hash_fehlt'); END IF;
  INSERT INTO faktura_idempotenz (schluessel, art, nutzdaten_hash, lease_bis)
  VALUES (p_schluessel, p_art, p_hash, now() + interval '2 minutes') ON CONFLICT (schluessel) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 1 THEN RETURN jsonb_build_object('zustand', 'neu'); END IF;
  SELECT * INTO z FROM faktura_idempotenz WHERE schluessel = p_schluessel FOR UPDATE;
  -- Altbestand (ohne Hash): nie für beliebige neue Nutzdaten als Wiederholung akzeptieren, nie automatisch neu ausführen
  IF z.herkunft IS NOT NULL OR z.nutzdaten_hash IS NULL THEN
    IF z.status = 'fertig' THEN RETURN jsonb_build_object('zustand', 'alt_fertig', 'invoice_id', z.invoice_id); END IF;
    RETURN jsonb_build_object('zustand', 'alt_unklar', 'invoice_id', z.invoice_id);
  END IF;
  IF z.nutzdaten_hash <> p_hash THEN RETURN jsonb_build_object('zustand', 'konflikt'); END IF;
  IF z.status = 'fertig' THEN RETURN jsonb_build_object('zustand', 'fertig', 'antwort', z.antwort, 'http_status', z.http_status); END IF;
  IF z.status = 'angelegt' OR z.invoice_id IS NOT NULL THEN RETURN jsonb_build_object('zustand', 'angelegt', 'invoice_id', z.invoice_id); END IF;
  IF COALESCE(z.lease_bis, z.aktualisiert_am + interval '2 minutes') > now() THEN RETURN jsonb_build_object('zustand', 'laeuft'); END IF;
  UPDATE faktura_idempotenz SET lease_bis = now() + interval '2 minutes', versuche = versuche + 1, aktualisiert_am = now() WHERE schluessel = p_schluessel;
  RETURN jsonb_build_object('zustand', 'wiederaufnahme');
END; $$;

--
-- Name: faktura_offen_berechne(numeric, numeric, text, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_offen_berechne(p_gross numeric, p_paid numeric, p_status text, p_gutschriften numeric, OUT offen numeric, OUT gutschrift numeric, OUT guthaben numeric) RETURNS record
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
  gross numeric := COALESCE(p_gross, 0);
  p numeric := COALESCE(p_paid, 0);
  g numeric := COALESCE(p_gutschriften, 0);
  bezahlt numeric; rest numeric; ueberzahlung numeric := 0;
BEGIN
  IF gross < 0 THEN bezahlt := 0;
  ELSIF p_status = 'bezahlt' THEN bezahlt := CASE WHEN p > 0 THEN LEAST(p, gross) ELSE gross END;
  ELSE bezahlt := LEAST(GREATEST(p, 0), gross);
  END IF;
  IF p_status <> 'bezahlt' AND gross >= 0 AND p > gross + 0.005 THEN ueberzahlung := p - gross; END IF;
  rest := GREATEST(0, round(gross - bezahlt, 2));
  gutschrift := LEAST(g, rest);
  offen := round(rest - gutschrift, 2);
  guthaben := round((g - gutschrift) + ueberzahlung, 2);
END; $$;

--
-- Name: faktura_status_abgleichen(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_status_abgleichen(p_nummer text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE inv invoices%ROWTYPE; f record; soll text;
BEGIN
  IF p_nummer IS NULL OR p_nummer = '' THEN RETURN; END IF;
  SELECT * INTO inv FROM invoices WHERE invoice_number = p_nummer AND invoice_type <> 'gutschrift' AND status <> 'storniert' ORDER BY created_at LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO f FROM faktura_offen_berechne(inv.gross_amount, inv.paid_amount, inv.status, faktura_gutschriften_summe(p_nummer));
  soll := CASE WHEN inv.paid_amount > 0 AND f.offen <= 0.01 THEN 'bezahlt' WHEN inv.status = 'bezahlt' AND f.offen > 0.01 THEN 'offen' ELSE inv.status END;
  IF soll <> inv.status THEN
    UPDATE invoices SET status = soll, updated_at = now() WHERE id = inv.id;
    INSERT INTO abrechnung_historie (aktion, invoice_id, invoice_number, project_id, grund, details)
    VALUES ('status_geaendert', inv.id, inv.invoice_number, inv.project_id, 'Status nach Änderung an Gutschriften abgeglichen',
            jsonb_build_object('status', jsonb_build_object('von', inv.status, 'auf', soll), 'offen', f.offen, 'gutschrift', f.gutschrift));
  END IF;
END; $$;

--
-- Name: faktura_status_setzen(uuid, text, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_status_setzen(p_invoice_id uuid, p_ziel text, p_user uuid DEFAULT NULL::uuid, p_grund text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE
  inv invoices%ROWTYPE; f record; g numeric; erg jsonb; manuell numeric; st_neu text; regulaer integer; entfernt jsonb;
BEGIN
  IF p_ziel NOT IN ('bezahlt', 'offen') THEN RETURN jsonb_build_object('ok', false, 'code', 'ZIEL_UNGUELTIG'); END IF;
  SELECT * INTO inv FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'NICHT_GEFUNDEN'); END IF;
  IF inv.status = 'storniert' THEN
    RETURN jsonb_build_object('ok', false, 'code', CASE WHEN p_ziel = 'bezahlt' THEN 'ZAHLUNG_AUF_STORNIERT' ELSE 'STORNIERT_FINAL' END);
  END IF;
  IF inv.invoice_type = 'gutschrift' THEN
    IF p_ziel = 'offen' THEN RETURN jsonb_build_object('ok', true, 'status', inv.status, 'gebucht', 0); END IF;
    RETURN jsonb_build_object('ok', false, 'code', 'GUTSCHRIFT_KEINE_ZAHLUNG');
  END IF;

  IF p_ziel = 'bezahlt' THEN
    g := faktura_gutschriften_summe(inv.invoice_number);
    SELECT * INTO f FROM faktura_offen_berechne(inv.gross_amount, inv.paid_amount, inv.status, g);
    IF f.offen > 0.01 THEN
      erg := faktura_zahlung_buchen(p_invoice_id, f.offen, CURRENT_DATE, 'Als bezahlt markiert' || COALESCE(': ' || p_grund, ''), NULL, 'manuell_bezahlt');
      IF NOT COALESCE((erg ->> 'ok')::boolean, false) THEN RETURN erg; END IF;
      INSERT INTO abrechnung_historie (aktion, invoice_id, invoice_number, project_id, user_id, grund, details)
      VALUES ('zahlung_geaendert', inv.id, inv.invoice_number, inv.project_id, p_user, COALESCE(p_grund, 'Manuell als bezahlt markiert'),
              jsonb_build_object('status', jsonb_build_object('von', inv.status, 'auf', 'bezahlt'),
                                 'bezahlt', jsonb_build_object('von', inv.paid_amount, 'auf', (erg ->> 'paid_amount')::numeric), 'gebucht', f.offen, 'gutschrift', f.gutschrift));
      RETURN jsonb_build_object('ok', true, 'status', 'bezahlt', 'gebucht', f.offen, 'paid_amount', (erg ->> 'paid_amount')::numeric);
    END IF;
    st_neu := CASE WHEN inv.paid_amount > 0 THEN 'bezahlt' ELSE inv.status END;
    IF st_neu <> inv.status THEN
      UPDATE invoices SET status = st_neu, updated_at = now() WHERE id = inv.id;
      INSERT INTO abrechnung_historie (aktion, invoice_id, invoice_number, project_id, user_id, grund, details)
      VALUES ('status_geaendert', inv.id, inv.invoice_number, inv.project_id, p_user, COALESCE(p_grund, 'Manuell als bezahlt markiert (nichts mehr offen)'),
              jsonb_build_object('status', jsonb_build_object('von', inv.status, 'auf', st_neu)));
    END IF;
    RETURN jsonb_build_object('ok', true, 'status', st_neu, 'gebucht', 0, 'ausgeglichen', inv.paid_amount <= 0);
  END IF;

  -- p_ziel = 'offen'
  SELECT count(*) INTO regulaer FROM invoice_payments WHERE invoice_id = inv.id AND quelle IS DISTINCT FROM 'manuell_bezahlt';
  SELECT COALESCE(SUM(amount), 0) INTO manuell FROM invoice_payments WHERE invoice_id = inv.id AND quelle = 'manuell_bezahlt';
  IF regulaer > 0 THEN                                                       -- reguläre Zahlungen werden NIE gelöscht oder verändert
    INSERT INTO abrechnung_historie (aktion, invoice_id, invoice_number, project_id, user_id, grund, details)
    VALUES ('status_geaendert', inv.id, inv.invoice_number, inv.project_id, p_user, 'Zurücksetzen auf offen abgelehnt',
            jsonb_build_object('abgelehnt', 'ZAHLUNGEN_VORHANDEN', 'regulaere_zahlungen', regulaer, 'bezahlt', inv.paid_amount));
    RETURN jsonb_build_object('ok', false, 'code', 'ZAHLUNGEN_VORHANDEN');
  END IF;
  IF abs(COALESCE(inv.paid_amount, 0) - manuell) > 0.01 THEN                 -- bezahlter Betrag nicht durch manuelle Zahlungszeilen erklärt: nichts verlieren
    INSERT INTO abrechnung_historie (aktion, invoice_id, invoice_number, project_id, user_id, grund, details)
    VALUES ('status_geaendert', inv.id, inv.invoice_number, inv.project_id, p_user, 'Zurücksetzen auf offen abgelehnt',
            jsonb_build_object('abgelehnt', 'ZAHLUNG_ABWEICHUNG', 'bezahlt', inv.paid_amount, 'summe_zahlungszeilen', manuell));
    RETURN jsonb_build_object('ok', false, 'code', 'ZAHLUNG_ABWEICHUNG', 'paid_amount', inv.paid_amount, 'summe_zahlungen', manuell);
  END IF;
  IF inv.status = 'offen' AND COALESCE(inv.paid_amount, 0) = 0 AND manuell = 0 THEN RETURN jsonb_build_object('ok', true, 'status', 'offen', 'gebucht', 0); END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'payment_date', payment_date)), '[]'::jsonb) INTO entfernt
    FROM invoice_payments WHERE invoice_id = inv.id AND quelle = 'manuell_bezahlt';
  DELETE FROM invoice_payments WHERE invoice_id = inv.id AND quelle = 'manuell_bezahlt';
  UPDATE invoices SET paid_amount = 0, status = 'offen', updated_at = now() WHERE id = inv.id;
  INSERT INTO abrechnung_historie (aktion, invoice_id, invoice_number, project_id, user_id, grund, details)
  VALUES ('status_geaendert', inv.id, inv.invoice_number, inv.project_id, p_user, COALESCE(p_grund, 'Manuell auf offen gesetzt'),
          jsonb_build_object('status', jsonb_build_object('von', inv.status, 'auf', 'offen'),
                             'bezahlt', jsonb_build_object('von', inv.paid_amount, 'auf', 0), 'zurueckgenommen', manuell, 'zahlungen', entfernt));
  RETURN jsonb_build_object('ok', true, 'status', 'offen', 'zurueckgenommen', manuell);
END; $$;

--
-- Name: faktura_zahlung_buchen(uuid, numeric, date, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_zahlung_buchen(p_invoice_id uuid, p_amount numeric, p_payment_date date, p_note text, p_request_key text, p_quelle text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE
  inv invoices%ROWTYPE; alt invoice_payments%ROWTYPE; f record; neu_paid numeric; voll boolean; g numeric;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN RETURN jsonb_build_object('ok', false, 'code', 'BETRAG_UNGUELTIG'); END IF;
  SELECT * INTO inv FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'NICHT_GEFUNDEN'); END IF;

  IF p_request_key IS NOT NULL THEN
    SELECT * INTO alt FROM invoice_payments WHERE request_key = p_request_key;
    IF FOUND THEN
      IF alt.invoice_id <> p_invoice_id OR alt.amount <> round(p_amount, 2) OR (p_payment_date IS NOT NULL AND alt.payment_date <> p_payment_date) THEN
        RETURN jsonb_build_object('ok', false, 'code', 'KEY_KONFLIKT');          -- derselbe Schlüssel, andere Nutzdaten
      END IF;
      RETURN jsonb_build_object('ok', true, 'wiederholt', true, 'paid_amount', inv.paid_amount, 'vollstaendig_bezahlt', inv.status = 'bezahlt');
    END IF;
  END IF;

  IF inv.status = 'storniert' THEN RETURN jsonb_build_object('ok', false, 'code', 'ZAHLUNG_AUF_STORNIERT'); END IF;

  g := faktura_gutschriften_summe(inv.invoice_number);
  SELECT * INTO f FROM faktura_offen_berechne(inv.gross_amount, inv.paid_amount, inv.status, g);
  IF p_amount - f.offen > 0.01 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UEBER_OFFEN', 'offen', f.offen, 'gutschrift', f.gutschrift);
  END IF;

  neu_paid := round(inv.paid_amount + p_amount, 2);
  voll := f.offen - p_amount <= 0.01;
  INSERT INTO invoice_payments (invoice_id, amount, payment_date, note, request_key, quelle)
  VALUES (p_invoice_id, p_amount, COALESCE(p_payment_date, CURRENT_DATE), p_note, p_request_key, p_quelle);
  UPDATE invoices SET paid_amount = neu_paid,
                      status = CASE WHEN voll THEN 'bezahlt' WHEN status = 'bezahlt' THEN 'offen' ELSE status END,
                      updated_at = now()
   WHERE id = p_invoice_id;
  RETURN jsonb_build_object('ok', true, 'paid_amount', neu_paid, 'vollstaendig_bezahlt', voll);
END; $$;

--
-- Name: faktura_zahlung_loeschen(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.faktura_zahlung_loeschen(p_payment_id uuid) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE
  pay invoice_payments%ROWTYPE; inv invoices%ROWTYPE; f record; neu_paid numeric; neuer_status text; g numeric;
BEGIN
  SELECT * INTO pay FROM invoice_payments WHERE id = p_payment_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'NICHT_GEFUNDEN'); END IF;
  SELECT * INTO inv FROM invoices WHERE id = pay.invoice_id FOR UPDATE;
  SELECT * INTO pay FROM invoice_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'NICHT_GEFUNDEN'); END IF;
  DELETE FROM invoice_payments WHERE id = p_payment_id;
  IF NOT FOUND OR inv.id IS NULL THEN RETURN jsonb_build_object('ok', true); END IF;

  neu_paid := GREATEST(0, round(inv.paid_amount - pay.amount, 2));
  neuer_status := inv.status;
  IF inv.status <> 'storniert' THEN
    g := faktura_gutschriften_summe(inv.invoice_number);
    SELECT * INTO f FROM faktura_offen_berechne(inv.gross_amount, neu_paid, CASE WHEN inv.status = 'bezahlt' THEN 'offen' ELSE inv.status END, g);
    neuer_status := CASE WHEN neu_paid > 0 AND f.offen <= 0.01 THEN 'bezahlt' WHEN inv.status = 'bezahlt' THEN 'offen' ELSE inv.status END;
  END IF;
  UPDATE invoices SET paid_amount = neu_paid, status = neuer_status, updated_at = now() WHERE id = inv.id;
  RETURN jsonb_build_object('ok', true, 'paid_amount', neu_paid, 'status', neuer_status);
END; $$;

--
-- Name: invoice_archive_unveraenderbar(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoice_archive_unveraenderbar() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'invoice_archive ist unveraenderbar (GoBD): % nicht erlaubt', TG_OP; END; $$;

--
-- Name: is_statiker(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_statiker() RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'statiker')::boolean, false)
$$;

--
-- Name: katalog_artikel_schutz(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.katalog_artikel_schutz() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_rolle text;
begin
  if tg_op = 'INSERT' then
    if new.freigabestatus <> 'nicht_freigegeben' then
      raise exception 'Neue Katalogartikel müssen als nicht freigegeben angelegt werden.';
    end if;
    return new;
  end if;

  -- Originalwerte sind unveränderlich
  if new.hersteller_id is distinct from old.hersteller_id
     or new.system_id is distinct from old.system_id
     or new.dokument_id is distinct from old.dokument_id
     or new.artikelnummer_original is distinct from old.artikelnummer_original
     or new.attribute_roh is distinct from old.attribute_roh then
    raise exception 'Hersteller, System, Dokument, Original-Artikelnummer und Rohwerte sind unveränderlich.';
  end if;

  -- Freigabe: nur Admin, nur nach Prüfung, nur mit geklärter Gewichtsart
  if new.freigabestatus = 'freigegeben' and old.freigabestatus is distinct from 'freigegeben' then
    select role into v_rolle from public.profiles where id = new.freigegeben_von;
    if v_rolle is distinct from 'admin' then
      raise exception 'Gewichte dürfen nur von einem Admin freigegeben werden.';
    end if;
    if new.pruefstatus <> 'geprueft' then
      raise exception 'Freigabe nur für geprüfte Artikel.';
    end if;
    if new.gewicht_referenz_kg is not null and new.gewichtsart = 'herstellerangabe_unklar' then
      raise exception 'Bitte zuerst die Gewichtsart klären (ca., nenn).';
    end if;
    new.freigegeben_am := now();
  end if;

  -- Wird ein freigegebenes Gewicht (oder seine Art) geändert, fällt die Freigabe weg
  if old.freigabestatus = 'freigegeben' and new.freigabestatus = 'freigegeben'
     and (new.gewicht_referenz_kg is distinct from old.gewicht_referenz_kg or new.gewichtsart is distinct from old.gewichtsart) then
    new.freigabestatus := 'nicht_freigegeben';
    new.freigegeben_von := null;
    new.freigegeben_am := null;
    new.pruefstatus := 'ungeprueft';
  end if;

  new.updated_at := now();
  return new;
end $$;

--
-- Name: katalog_artikel_verlauf(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.katalog_artikel_verlauf() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_aktion text;
begin
  if tg_op = 'INSERT' then
    insert into public.katalog_artikel_historie (artikel_id, geaendert_von, aktion, vorher, nachher)
    values (new.id, coalesce(auth.uid(), new.created_by), 'angelegt', null, to_jsonb(new));
    return new;
  end if;
  v_aktion := case
    when new.freigabestatus = 'freigegeben' and old.freigabestatus <> 'freigegeben' then 'freigegeben'
    when new.freigabestatus <> 'freigegeben' and old.freigabestatus = 'freigegeben' then 'freigabe_entzogen'
    else 'geaendert' end;
  if to_jsonb(new) - 'updated_at' is distinct from to_jsonb(old) - 'updated_at' then
    insert into public.katalog_artikel_historie (artikel_id, geaendert_von, aktion, vorher, nachher)
    values (new.id, coalesce(auth.uid(), new.freigegeben_von), v_aktion, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end $$;

--
-- Name: ki_jobs_cleanup(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ki_jobs_cleanup(alter_tage integer DEFAULT 30) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
declare
  geloescht int;
begin
  delete from public.ki_jobs
   where status in ('done', 'error')
     and fertig_am < now() - make_interval(days => alter_tage);
  get diagnostics geloescht = row_count;
  return geloescht;
end $$;

--
-- Name: lager_gleiche_artikel_ab(uuid, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lager_gleiche_artikel_ab(p_inventory uuid, p_ziel integer, p_hinweis text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_ziel integer := greatest(coalesce(p_ziel, 0), 0);
  v_ist integer;
  v_rest integer;
  v_haupt uuid;
  v_pos jsonb := '[]'::jsonb;
  r record;
  v_nimm integer;
begin
  select coalesce(sum(b.menge), 0) into v_ist from public.bestand b join public.lagerorte l on l.id = b.lagerort_id
   where b.inventory_id = p_inventory and b.zustand = 'frei' and l.typ in ('standort', 'lagerbereich', 'lagerplatz');
  if v_ziel = v_ist then return; end if;

  if v_ziel > v_ist then
    select id into v_haupt from public.lagerorte where schluessel = 'HAUPTLAGER';
    perform public.buche_beleg('IP', jsonb_build_array(jsonb_build_object('inventory_id', p_inventory, 'menge', v_ziel - v_ist, 'nach_lagerort', v_haupt, 'nach_zustand', 'frei')),
                               null, null, 'Altweg: ' || p_hinweis);
  else
    v_rest := v_ist - v_ziel;
    for r in select b.lagerort_id, b.menge from public.bestand b join public.lagerorte l on l.id = b.lagerort_id
              where b.inventory_id = p_inventory and b.zustand = 'frei' and b.menge > 0 and l.typ in ('standort', 'lagerbereich', 'lagerplatz')
              order by b.menge desc, b.lagerort_id loop
      exit when v_rest <= 0;
      v_nimm := least(v_rest, r.menge);
      v_pos := v_pos || jsonb_build_object('inventory_id', p_inventory, 'menge', v_nimm, 'von_lagerort', r.lagerort_id, 'von_zustand', 'frei');
      v_rest := v_rest - v_nimm;
    end loop;
    perform public.buche_beleg('IM', v_pos, null, null, 'Altweg: ' || p_hinweis);
  end if;
end $$;

--
-- Name: lager_gleiche_baustelle_ab(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lager_gleiche_baustelle_ab(p_inventory uuid, p_project uuid, p_hinweis text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_frei integer;
  v_res integer;
  v_ort uuid;
  v_zustand text;
  v_ist integer;
  v_ziel integer;
begin
  if p_inventory is null or p_project is null then return; end if;
  select greatest(coalesce(sum(quantity), 0), 0), greatest(coalesce(sum(reserved_quantity), 0), 0) into v_frei, v_res
    from public.site_stock where inventory_id = p_inventory and project_id = p_project;
  select id into v_ort from public.lagerorte where typ = 'baustelle' and project_id = p_project;
  if v_ort is null then
    if v_frei = 0 and v_res = 0 then return; end if;
    if not exists (select 1 from public.projects where id = p_project) then return; end if;
    v_ort := public.lagerort_fuer_projekt(p_project);
  end if;
  foreach v_zustand in array array['frei', 'reserviert'] loop
    v_ziel := case when v_zustand = 'frei' then v_frei else v_res end;
    select coalesce(menge, 0) into v_ist from public.bestand where inventory_id = p_inventory and lagerort_id = v_ort and zustand = v_zustand;
    v_ist := coalesce(v_ist, 0);
    if v_ziel > v_ist then
      perform public.buche_beleg('IP', jsonb_build_array(jsonb_build_object('inventory_id', p_inventory, 'menge', v_ziel - v_ist, 'nach_lagerort', v_ort, 'nach_zustand', v_zustand)),
                                 null, p_project, 'Altweg: ' || p_hinweis);
    elsif v_ziel < v_ist then
      perform public.buche_beleg('IM', jsonb_build_array(jsonb_build_object('inventory_id', p_inventory, 'menge', v_ist - v_ziel, 'von_lagerort', v_ort, 'von_zustand', v_zustand)),
                                 null, p_project, 'Altweg: ' || p_hinweis);
    end if;
  end loop;
end $$;

--
-- Name: lagerort_fuer_projekt(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lagerort_fuer_projekt(p_project uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_id uuid;
  v_name text;
begin
  select id into v_id from public.lagerorte where typ = 'baustelle' and project_id = p_project;
  if v_id is not null then return v_id; end if;
  select coalesce(name, p_project::text) into v_name from public.projects where id = p_project;
  if not found then raise exception 'Projekt % nicht gefunden.', p_project; end if;
  insert into public.lagerorte (schluessel, name, typ, project_id)
  values ('BST-' || p_project::text, 'Baustelle ' || v_name, 'baustelle', p_project)
  on conflict do nothing;
  select id into v_id from public.lagerorte where typ = 'baustelle' and project_id = p_project;
  return v_id;
end $$;

--
-- Name: material_rentals_schutz(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.material_rentals_schutz() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'entwurf' then raise exception 'Nur Entwürfe einer Materialvermietung können gelöscht werden.'; end if;
    return old;
  end if;
  if old.status = 'abgerechnet' and (
       new.positions is distinct from old.positions or new.customer_name is distinct from old.customer_name or new.customer_id is distinct from old.customer_id
       or new.netto_vorschau is distinct from old.netto_vorschau or new.tax_rate is distinct from old.tax_rate
       or new.lagerort_id is distinct from old.lagerort_id or new.mietbeginn is distinct from old.mietbeginn
       or new.mietende_tatsaechlich is distinct from old.mietende_tatsaechlich) then
    raise exception 'Eine abgerechnete Materialvermietung kann nicht mehr geändert werden.';
  end if;
  new.updated_at := now();
  return new;
end $$;

--
-- Name: material_sales_schutz(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.material_sales_schutz() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'entwurf' then raise exception 'Ein abgerechneter Materialverkauf kann nicht gelöscht werden.'; end if;
    return old;
  end if;
  if old.status = 'abgerechnet' and (
       new.positions is distinct from old.positions or new.customer_name is distinct from old.customer_name or new.customer_id is distinct from old.customer_id
       or new.netto is distinct from old.netto or new.brutto is distinct from old.brutto or new.tax_rate is distinct from old.tax_rate
       or new.lagerort_id is distinct from old.lagerort_id or new.verkaufsdatum is distinct from old.verkaufsdatum) then
    raise exception 'Ein abgerechneter Materialverkauf kann nicht mehr geändert werden.';
  end if;
  new.updated_at := now();
  return new;
end $$;

--
-- Name: nachtraege_setzen(uuid, integer, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.nachtraege_setzen(p_project uuid, p_erwartet integer, p_neu jsonb) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
declare
  n integer;
begin
  update public.projects
     set data = jsonb_set(coalesce(data, '{}'::jsonb), '{nachtraege}', coalesce(p_neu, '[]'::jsonb), true),
         nachtraege_version = nachtraege_version + 1
   where id = p_project and nachtraege_version = p_erwartet;
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

--
-- Name: next_delivery_note_number(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_delivery_note_number() RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE
  y int := extract(year from current_date)::int;
  n int;
BEGIN
  INSERT INTO delivery_note_counters (year, last_number)
  VALUES (y, 1)
  ON CONFLICT (year)
  DO UPDATE SET last_number = delivery_note_counters.last_number + 1
  RETURNING last_number INTO n;

  RETURN 'LS-' || y || '-' || lpad(n::text, 4, '0');
END;
$$;

--
-- Name: next_invoice_number(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_invoice_number(p_prefix text DEFAULT 'RE'::text) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE
  y int := extract(year from current_date)::int;
  n int;
BEGIN
  INSERT INTO invoice_counters (year, prefix, last_number)
  VALUES (y, p_prefix, 1)
  ON CONFLICT (year, prefix)
  DO UPDATE SET last_number = invoice_counters.last_number + 1
  RETURNING last_number INTO n;

  RETURN p_prefix || '-' || y || '-' || lpad(n::text, 4, '0');
END;
$$;

--
-- Name: next_number(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_number(p_category text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

--
-- Name: protokolliere_aenderung(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protokolliere_aenderung() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

--
-- Name: rechnung_anlegen_zugeordnet(text, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rechnung_anlegen_zugeordnet(p_art text, p_za_id text, p_token text, p_params jsonb) RETURNS public.invoices
    LANGUAGE plpgsql
    AS $$
declare
  v_row invoices; v_projekt uuid; v_erg text;
begin
  v_projekt := (p_params ->> 'p_project_id')::uuid;
  if v_projekt is null or p_art not in ('aufmass', 'vorhaltung') then raise exception 'zuordnung_ungueltig'; end if;

  v_row := public.create_invoice(
    p_prefix := p_params ->> 'p_prefix',
    p_project_id := v_projekt,
    p_customer_id := nullif(p_params ->> 'p_customer_id', '')::uuid,
    p_customer_name := p_params ->> 'p_customer_name',
    p_customer_address := p_params ->> 'p_customer_address',
    p_positions := p_params -> 'p_positions',
    p_net_amount := (p_params ->> 'p_net_amount')::numeric,
    p_tax_rate := (p_params ->> 'p_tax_rate')::numeric,
    p_tax_amount := (p_params ->> 'p_tax_amount')::numeric,
    p_gross_amount := (p_params ->> 'p_gross_amount')::numeric,
    p_invoice_date := (p_params ->> 'p_invoice_date')::date,
    p_due_date := (p_params ->> 'p_due_date')::date,
    p_notes := p_params ->> 'p_notes',
    p_company_snapshot := nullif(p_params -> 'p_company_snapshot', 'null'::jsonb),
    p_invoice_type := p_params ->> 'p_invoice_type',
    p_reference_invoice_number := p_params ->> 'p_reference_invoice_number'
  );

  if p_art = 'aufmass' then
    v_erg := public.aufmass_zuordnen(v_projekt, p_za_id, 'abschliessen', null, p_token, v_row.id::text, v_row.invoice_number, null, to_char(current_date, 'YYYY-MM-DD'));
  else
    v_erg := public.vorhaltung_zuordnen(v_projekt, 'abschliessen', null, null, p_token, v_row.id::text, v_row.invoice_number, null);
  end if;
  if v_erg <> 'ok' then raise exception 'zuordnung_fehlgeschlagen:%', v_erg; end if;
  return v_row;
end;
$$;

--
-- Name: storniere_beleg(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.storniere_beleg(p_beleg uuid, p_user uuid DEFAULT NULL::uuid, p_grund text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_orig public.materialbelege%rowtype;
  v_pos jsonb;
begin
  select * into v_orig from public.materialbelege where id = p_beleg;
  if not found then raise exception 'Beleg nicht gefunden.'; end if;
  if v_orig.storno_von is not null then raise exception 'Ein Storno-Beleg kann nicht storniert werden.'; end if;
  if exists (select 1 from public.materialbelege where storno_von = p_beleg) then raise exception 'Beleg % ist bereits storniert.', v_orig.belegnummer; end if;
  select jsonb_agg(jsonb_build_object('inventory_id', inventory_id, 'menge', menge,
           'von_lagerort', nach_lagerort, 'von_zustand', nach_zustand, 'nach_lagerort', von_lagerort, 'nach_zustand', von_zustand))
    into v_pos from public.materialbeleg_positionen where beleg_id = p_beleg;
  return public.buche_beleg('ST', v_pos, p_user, v_orig.project_id, coalesce(p_grund, 'Storno von ' || v_orig.belegnummer), v_orig.referenz_typ, v_orig.referenz_id, p_beleg);
end $$;

--
-- Name: storniere_lager(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.storniere_lager(p_beleg uuid, p_user uuid DEFAULT NULL::uuid, p_grund text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_orig public.materialbelege%rowtype;
  v_pos jsonb;
begin
  select * into v_orig from public.materialbelege where id = p_beleg;
  if not found then raise exception 'Beleg nicht gefunden.'; end if;
  if v_orig.storno_von is not null then raise exception 'Ein Storno-Beleg kann nicht storniert werden.'; end if;
  if exists (select 1 from public.materialbelege where storno_von = p_beleg) then raise exception 'Beleg % ist bereits storniert.', v_orig.belegnummer; end if;
  select jsonb_agg(jsonb_build_object('inventory_id', inventory_id, 'menge', menge,
           'von_lagerort', nach_lagerort, 'von_zustand', nach_zustand, 'nach_lagerort', von_lagerort, 'nach_zustand', von_zustand))
    into v_pos from public.materialbeleg_positionen where beleg_id = p_beleg;
  return public.buche_lager('ST', v_pos, p_user, v_orig.project_id, coalesce(p_grund, 'Storno von ' || v_orig.belegnummer), v_orig.referenz_typ, v_orig.referenz_id, p_beleg);
end $$;

--
-- Name: touch_subscriptions_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_subscriptions_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.updated_at = now();
  return new;
end $$;

--
-- Name: trg_inventory_spiegeln(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_inventory_spiegeln() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if current_setting('lager.sync', true) = '1' then return null; end if;
  begin
    perform public.lager_gleiche_artikel_ab(new.id, new.quantity, 'inventory.quantity geändert');
  exception when others then
    raise warning 'Lager-Spiegelung (inventory %) fehlgeschlagen: %', new.id, sqlerrm;
  end;
  return null;
end $$;

--
-- Name: trg_site_stock_spiegeln(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_site_stock_spiegeln() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if current_setting('lager.sync', true) = '1' then return null; end if;
  begin
    if tg_op in ('UPDATE', 'DELETE') then
      perform public.lager_gleiche_baustelle_ab(old.inventory_id, old.project_id, 'site_stock geändert');
    end if;
    if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.inventory_id is distinct from old.inventory_id or new.project_id is distinct from old.project_id) then
      perform public.lager_gleiche_baustelle_ab(new.inventory_id, new.project_id, 'site_stock geändert');
    end if;
  exception when others then
    raise warning 'Lager-Spiegelung (site_stock) fehlgeschlagen: %', sqlerrm;
  end;
  return null;
end $$;

--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

--
-- Name: vorhaltung_zuordnen(uuid, text, jsonb, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.vorhaltung_zuordnen(p_project uuid, p_aktion text, p_periode jsonb DEFAULT NULL::jsonb, p_erwartet_bis text DEFAULT NULL::text, p_token text DEFAULT NULL::text, p_invoice_id text DEFAULT NULL::text, p_invoice_number text DEFAULT NULL::text, p_neu_invoice_id text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql
    AS $_$
declare
  d jsonb; arr jsonb; neu jsonb := '[]'::jsonb; e jsonb; gefunden boolean := false; maxbis text := null; n integer; ziel text;
begin
  select data into d from public.projects where id = p_project for update;
  if not found then return 'projekt_fehlt'; end if;
  arr := coalesce(d -> 'vorhaltePerioden', '[]'::jsonb);
  if jsonb_typeof(arr) <> 'array' then arr := '[]'::jsonb; end if;

  for e in select * from jsonb_array_elements(arr) loop
    if e ? 'reserviertAm' and not (e ? 'rechnungId') and (e ->> 'reserviertAm')::timestamptz < now() - interval '15 minutes' then
      continue;
    end if;
    neu := neu || jsonb_build_array(e);
  end loop;
  arr := neu; neu := '[]'::jsonb;

  if p_aktion in ('abschliessen', 'ersetzen') then
    ziel := case when p_aktion = 'abschliessen' then p_invoice_id else p_neu_invoice_id end;
    if ziel is null or not exists (select 1 from public.invoices where id::text = ziel and project_id = p_project) then return 'rechnung_ungueltig'; end if;
    if exists (select 1 from jsonb_array_elements(arr) x where x ->> 'rechnungId' = ziel)
       or exists (select 1 from jsonb_array_elements(coalesce(d -> 'zwischenaufmasse', '[]'::jsonb)) x where x ->> 'rechnungId' = ziel) then
      return 'rechnung_doppelt';
    end if;
  end if;

  if p_aktion = 'reservieren' then
    if p_periode is null or p_token is null
       or coalesce(p_periode ->> 'von', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p_periode ->> 'bis', '') !~ '^\d{4}-\d{2}-\d{2}$'
       or (p_periode ->> 'von') >= (p_periode ->> 'bis')
       or coalesce((p_periode ->> 'intervalle')::numeric, 0) < 1 or coalesce((p_periode ->> 'netto')::numeric, -1) < 0 then
      return 'ungueltig';
    end if;
    for e in select * from jsonb_array_elements(arr) loop
      if (e ->> 'von') < (p_periode ->> 'bis') and (e ->> 'bis') > (p_periode ->> 'von') then
        return case when e ? 'rechnungId' then 'ueberschneidung' else 'reserviert' end;
      end if;
      if maxbis is null or (e ->> 'bis') > maxbis then maxbis := e ->> 'bis'; end if;
    end loop;
    if maxbis is distinct from p_erwartet_bis then return 'geaendert'; end if;
    arr := arr || jsonb_build_array(p_periode || jsonb_build_object('id', p_token, 'reserviertAm', to_jsonb(now()), 'erstelltAm', to_jsonb(now())));
  elsif p_aktion = 'abschliessen' then
    for e in select * from jsonb_array_elements(arr) loop
      if e ->> 'id' = p_token and e ? 'reserviertAm' and not (e ? 'rechnungId') then
        gefunden := true;
        e := (e - 'reserviertAm') || jsonb_build_object('rechnungId', p_invoice_id, 'rechnungNr', coalesce(p_invoice_number, ''));
      end if;
      neu := neu || jsonb_build_array(e);
    end loop;
    if not gefunden then return 'keine_reservierung'; end if;
    arr := neu;
  elsif p_aktion = 'freigeben' then
    for e in select * from jsonb_array_elements(arr) loop
      if e ->> 'id' = p_token and e ? 'reserviertAm' and not (e ? 'rechnungId') then gefunden := true; continue; end if;
      neu := neu || jsonb_build_array(e);
    end loop;
    if not gefunden then return 'keine_reservierung'; end if;
    arr := neu;
  elsif p_aktion = 'freigeben_rechnung' then
    for e in select * from jsonb_array_elements(arr) loop
      if e ->> 'rechnungId' = p_invoice_id then gefunden := true; continue; end if;
      neu := neu || jsonb_build_array(e);
    end loop;
    if not gefunden then return 'nicht_gefunden'; end if;
    arr := neu;
  elsif p_aktion = 'ersetzen' then
    for e in select * from jsonb_array_elements(arr) loop
      if e ->> 'rechnungId' = p_invoice_id then
        gefunden := true;
        e := e || jsonb_build_object('rechnungId', p_neu_invoice_id, 'rechnungNr', coalesce(p_invoice_number, ''));
      end if;
      neu := neu || jsonb_build_array(e);
    end loop;
    if not gefunden then return 'nicht_gefunden'; end if;
    arr := neu;
  else
    return 'aktion_unbekannt';
  end if;

  update public.projects
     set data = jsonb_set(d, '{vorhaltePerioden}', arr, true), aufmass_version = aufmass_version + 1
   where id = p_project;
  get diagnostics n = row_count;
  return case when n = 1 then 'ok' else 'fehler' end;
end;
$_$;

--
-- Name: abrechnung_historie; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.abrechnung_historie (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    aktion text NOT NULL,
    invoice_id uuid,
    invoice_number text,
    project_id uuid,
    user_id uuid,
    grund text,
    details jsonb
);

--
-- Name: abrechnung_m2; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.abrechnung_m2 (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    art text NOT NULL,
    name text NOT NULL,
    preis_m2 numeric(10,2) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT abrechnung_m2_art_check CHECK ((art = ANY (ARRAY['grundpreis'::text, 'aufpreis'::text]))),
    CONSTRAINT abrechnung_m2_preis_m2_check CHECK (((preis_m2 >= (0)::numeric) AND (preis_m2 <= (10000)::numeric)))
);

--
-- Name: abrechnungsposten; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.abrechnungsposten (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    bezug_invoice_id uuid,
    kategorie text DEFAULT 'sonstiges'::text NOT NULL,
    bezeichnung text NOT NULL,
    menge numeric(12,3) DEFAULT 1 NOT NULL,
    einheit text DEFAULT 'Stk.'::text NOT NULL,
    einzelpreis numeric(12,2) DEFAULT 0 NOT NULL,
    notiz text,
    status text DEFAULT 'offen'::text NOT NULL,
    abgerechnet_invoice_id uuid,
    abgerechnet_invoice_number text,
    abgerechnet_am date,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    genehmigung_id uuid,
    eingangsrechnung_id uuid,
    CONSTRAINT abrechnungsposten_einzelpreis_check CHECK ((einzelpreis >= (0)::numeric)),
    CONSTRAINT abrechnungsposten_kategorie_check CHECK ((kategorie = ANY (ARRAY['baulage'::text, 'zusatzleistung'::text, 'material'::text, 'standzeit'::text, 'sonstiges'::text, 'genehmigung'::text, 'fremdleistung'::text]))),
    CONSTRAINT abrechnungsposten_menge_check CHECK ((menge > (0)::numeric)),
    CONSTRAINT abrechnungsposten_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'abgerechnet'::text, 'verworfen'::text])))
);

--
-- Name: absences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.absences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    employee_id uuid NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    type text NOT NULL,
    status text DEFAULT 'approved'::text,
    reason text,
    certificate_uploaded boolean DEFAULT false,
    created_by uuid,
    approved_by uuid,
    approved_at timestamp with time zone
);

--
-- Name: aenderungsprotokoll; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aenderungsprotokoll (
    id bigint NOT NULL,
    zeit timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid DEFAULT auth.uid(),
    tabelle text NOT NULL,
    aktion text NOT NULL,
    datensatz_id text,
    felder text[],
    CONSTRAINT aenderungsprotokoll_aktion_check CHECK ((aktion = ANY (ARRAY['angelegt'::text, 'geaendert'::text, 'geloescht'::text])))
);

--
-- Name: aenderungsprotokoll_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aenderungsprotokoll_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: aenderungsprotokoll_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aenderungsprotokoll_id_seq OWNED BY public.aenderungsprotokoll.id;

--
-- Name: anfrage_zugaenge; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.anfrage_zugaenge (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    token text NOT NULL,
    customer_id uuid,
    bezeichnung text,
    expires_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_by uuid,
    ansprechpartner text,
    ansprechpartner_email text,
    ansprechpartner_telefon text
);

--
-- Name: anmeldeprotokoll; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.anmeldeprotokoll (
    id bigint NOT NULL,
    zeit timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid,
    email_hash text,
    ereignis text NOT NULL,
    ip text,
    user_agent text,
    CONSTRAINT anmeldeprotokoll_ereignis_check CHECK ((ereignis = ANY (ARRAY['erfolg'::text, 'fehler'::text, 'gesperrt'::text])))
);

--
-- Name: anmeldeprotokoll_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.anmeldeprotokoll_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: anmeldeprotokoll_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.anmeldeprotokoll_id_seq OWNED BY public.anmeldeprotokoll.id;

--
-- Name: aufgaben; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aufgaben (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    titel text NOT NULL,
    beschreibung text,
    zugewiesen_an uuid,
    faellig date,
    bezug_art text DEFAULT 'allgemein'::text NOT NULL,
    bezug_id uuid,
    bezug_label text,
    erledigt boolean DEFAULT false NOT NULL,
    erledigt_am timestamp with time zone,
    erledigt_von uuid,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    erinnerungen jsonb DEFAULT '{}'::jsonb NOT NULL,
    erledigt_notiz text
);

--
-- Name: ausschreibung_dateien; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ausschreibung_dateien (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ausschreibung_id uuid NOT NULL,
    name text NOT NULL,
    ordner text DEFAULT ''::text NOT NULL,
    groesse bigint DEFAULT 0 NOT NULL,
    pfad text NOT NULL,
    hochgeladen boolean DEFAULT false NOT NULL,
    kategorie text DEFAULT 'sonstiges'::text NOT NULL,
    behandlung text DEFAULT 'lesen'::text NOT NULL,
    abgabe text DEFAULT 'keine'::text NOT NULL,
    separat boolean DEFAULT false NOT NULL,
    formblatt text,
    felder integer DEFAULT 0 NOT NULL,
    hinweis text,
    status text DEFAULT 'offen'::text NOT NULL,
    sortierung integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    werte jsonb,
    summe_netto numeric(14,2),
    nicht_noetig_grund text,
    ausgefuellt_pfad text,
    ausgefuellt_name text,
    ausgefuellt_groesse bigint,
    ausgefuellt_am timestamp with time zone,
    CONSTRAINT ausschreibung_dateien_abgabe_check CHECK ((abgabe = ANY (ARRAY['pflicht'::text, 'bedarf'::text, 'verlangen'::text, 'keine'::text]))),
    CONSTRAINT ausschreibung_dateien_behandlung_check CHECK ((behandlung = ANY (ARRAY['ausfuellen'::text, 'gaeb'::text, 'lesen'::text]))),
    CONSTRAINT ausschreibung_dateien_kategorie_check CHECK ((kategorie = ANY (ARRAY['formular'::text, 'gaeb'::text, 'vergabe'::text, 'plan'::text, 'statik'::text, 'foto'::text, 'termine'::text, 'sonstiges'::text]))),
    CONSTRAINT ausschreibung_dateien_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'in_arbeit'::text, 'fertig'::text, 'nicht_noetig'::text])))
);

--
-- Name: ausschreibungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ausschreibungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    titel text NOT NULL,
    vergabenummer text,
    auftraggeber text,
    massnahme text,
    leistung text,
    angebotsfrist timestamp without time zone,
    bindefrist date,
    status text DEFAULT 'in_bearbeitung'::text NOT NULL,
    notiz text,
    paket_name text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    plattform_url text,
    freigabe_von text,
    freigabe_am timestamp with time zone,
    beleg_pfad text,
    beleg_name text,
    abgegeben_am timestamp with time zone,
    customer_id uuid,
    CONSTRAINT ausschreibungen_status_check CHECK ((status = ANY (ARRAY['in_bearbeitung'::text, 'abgegeben'::text, 'beauftragt'::text, 'nicht_erhalten'::text, 'verworfen'::text])))
);

--
-- Name: bestand; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bestand (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    inventory_id uuid NOT NULL,
    lagerort_id uuid NOT NULL,
    zustand text NOT NULL,
    menge integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT bestand_menge_check CHECK ((menge >= 0)),
    CONSTRAINT bestand_zustand_check CHECK ((zustand = ANY (ARRAY['frei'::text, 'reserviert'::text, 'gesperrt'::text, 'in_pruefung'::text, 'defekt'::text, 'reparatur'::text])))
);

--
-- Name: besuche; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.besuche (
    id bigint NOT NULL,
    tag date DEFAULT ((now() AT TIME ZONE 'Europe/Berlin'::text))::date NOT NULL,
    zeit timestamp with time zone DEFAULT now() NOT NULL,
    pfad text NOT NULL,
    besucher text NOT NULL,
    quelle text,
    geraet text,
    CONSTRAINT besuche_geraet_check CHECK ((geraet = ANY (ARRAY['desktop'::text, 'mobil'::text, 'tablet'::text])))
);

--
-- Name: besuche_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.besuche ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.besuche_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: betriebsferien; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.betriebsferien (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    von date NOT NULL,
    bis date NOT NULL,
    wieder_ab date NOT NULL,
    rundmail_betreff text NOT NULL,
    rundmail_text text NOT NULL,
    abwesenheit_text text DEFAULT ''::text NOT NULL,
    versendet_am timestamp with time zone,
    versendet_anzahl integer,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT betriebsferien_check CHECK (((bis >= von) AND (wieder_ab > bis)))
);

--
-- Name: betriebskalender; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.betriebskalender (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    art text NOT NULL,
    bezeichnung text NOT NULL,
    von date NOT NULL,
    bis date NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT betriebskalender_art_check CHECK ((art = ANY (ARRAY['feiertag'::text, 'betriebsferien'::text]))),
    CONSTRAINT betriebskalender_check CHECK ((bis >= von))
);

--
-- Name: bewegungsarten; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bewegungsarten (
    code text NOT NULL,
    name text NOT NULL,
    braucht_von boolean NOT NULL,
    braucht_nach boolean NOT NULL,
    lagerort_regel text DEFAULT 'egal'::text NOT NULL,
    zustand_regel text DEFAULT 'egal'::text NOT NULL,
    nur_intern boolean DEFAULT false NOT NULL,
    sortierung integer DEFAULT 0 NOT NULL,
    aktiv boolean DEFAULT true NOT NULL,
    CONSTRAINT bewegungsarten_lagerort_regel_check CHECK ((lagerort_regel = ANY (ARRAY['egal'::text, 'gleich'::text, 'verschieden'::text]))),
    CONSTRAINT bewegungsarten_zustand_regel_check CHECK ((zustand_regel = ANY (ARRAY['egal'::text, 'gleich'::text, 'verschieden'::text])))
);

--
-- Name: buchhaltung_buchungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.buchhaltung_buchungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    belegdatum date NOT NULL,
    belegnummer text NOT NULL,
    buchungstext text NOT NULL,
    beleg_ref text,
    storno_von uuid,
    positionen jsonb NOT NULL,
    CONSTRAINT buchhaltung_buchungen_belegnummer_check CHECK ((length(btrim(belegnummer)) > 0)),
    CONSTRAINT buchhaltung_buchungen_buchungstext_check CHECK ((length(btrim(buchungstext)) > 0)),
    CONSTRAINT buchhaltung_buchungen_positionen_check CHECK (((jsonb_typeof(positionen) = 'array'::text) AND (jsonb_array_length(positionen) >= 2)))
);

--
-- Name: buchhaltung_konten; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.buchhaltung_konten (
    nummer text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name text NOT NULL,
    art text NOT NULL,
    aktiv boolean DEFAULT true NOT NULL,
    CONSTRAINT buchhaltung_konten_art_check CHECK ((art = ANY (ARRAY['bestand'::text, 'aufwand'::text, 'ertrag'::text]))),
    CONSTRAINT buchhaltung_konten_name_check CHECK ((length(btrim(name)) > 0)),
    CONSTRAINT buchhaltung_konten_nummer_check CHECK ((nummer ~ '^[0-9]{3,8}$'::text))
);

--
-- Name: cad_projekt_staende; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cad_projekt_staende (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cad_projekt_id uuid NOT NULL,
    revision integer NOT NULL,
    name text NOT NULL,
    daten jsonb NOT NULL,
    gespeichert_von uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: cad_projekt_verknuepfung_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cad_projekt_verknuepfung_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cad_projekt_id uuid NOT NULL,
    alt_project_id uuid,
    neu_project_id uuid,
    geaendert_von uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: cad_projekte; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cad_projekte (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid,
    name text NOT NULL,
    daten jsonb NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    erstellt_von uuid,
    geaendert_von uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    customer_id uuid,
    projektnummer text NOT NULL,
    status text DEFAULT 'entwurf'::text NOT NULL,
    projektnummer_gesperrt_am timestamp with time zone,
    CONSTRAINT cad_projekte_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 200))),
    CONSTRAINT cad_projekte_revision_check CHECK ((revision >= 1)),
    CONSTRAINT cad_projekte_status_check CHECK ((status = ANY (ARRAY['entwurf'::text, 'in_bearbeitung'::text, 'pruefung_erforderlich'::text, 'freigegeben'::text, 'abgeschlossen'::text, 'archiviert'::text])))
);

--
-- Name: cad_projektnummer_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cad_projektnummer_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cad_projekt_id uuid NOT NULL,
    alt text,
    neu text,
    geaendert_von uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    art text DEFAULT 'aenderung'::text NOT NULL,
    grund text,
    CONSTRAINT cad_projektnummer_log_art_check CHECK ((art = ANY (ARRAY['aenderung'::text, 'sperre'::text, 'korrektur'::text])))
);

--
-- Name: cad_projektnummer_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cad_projektnummer_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: cad_projektnummer_verwendung; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cad_projektnummer_verwendung (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cad_projekt_id uuid NOT NULL,
    projektnummer text NOT NULL,
    dokumenttyp text NOT NULL,
    dokument_id text,
    verwendet_von uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    ereignis text DEFAULT 'verwendung'::text NOT NULL,
    bezug_id uuid,
    fehler text,
    CONSTRAINT cad_projektnummer_verwendung_dokumenttyp_check CHECK ((dokumenttyp = ANY (ARRAY['angebot'::text, 'angebot_link'::text, 'auftragsbestaetigung'::text, 'rechnung'::text, 'rechnung_pruefung'::text, 'mahnung'::text, 'auftragsstand_link'::text, 'sonstiges'::text]))),
    CONSTRAINT cad_projektnummer_verwendung_ereignis_check CHECK ((ereignis = ANY (ARRAY['verwendung'::text, 'versand_fehlgeschlagen'::text])))
);

--
-- Name: cockpit_zugriff; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cockpit_zugriff (
    user_id uuid NOT NULL,
    freigegeben_von uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: company_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_settings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    company_name text,
    street text,
    zip text,
    city text,
    phone text,
    email text,
    website text,
    steuer_nr text,
    ust_id text,
    bank_name text,
    iban text,
    bic text,
    depot_address text,
    onboarding_done boolean DEFAULT false NOT NULL,
    calc_hourly_rate numeric(10,2) DEFAULT 65,
    calc_hours_per_sqm numeric(6,2) DEFAULT 2.0,
    calc_transport_per_kg numeric(10,2) DEFAULT 0.80,
    calc_transport_min numeric(10,2) DEFAULT 250,
    calc_trip_flat numeric(10,2) DEFAULT 0,
    calc_permit_low numeric(10,2) DEFAULT 250,
    calc_permit_high numeric(10,2) DEFAULT 450,
    calc_crane_day numeric(10,2) DEFAULT 850,
    mahnung_pauschale numeric(10,2) DEFAULT 5.00,
    mahnung_verzugszinssatz numeric(5,2) DEFAULT 10.52,
    preisliste_geruesttypen jsonb DEFAULT '[]'::jsonb,
    calc_festpreis_pro_m2 numeric(10,2),
    angebotene_geruesttypen jsonb,
    tour_standort_erfassen boolean DEFAULT true NOT NULL,
    tour_fahrt_dauer_min integer DEFAULT 180 NOT NULL,
    tour_letzter_start_min integer DEFAULT 900 NOT NULL,
    lv_firmenwerte jsonb,
    lv_standardpreise jsonb,
    mahnung_erinnerung_tage integer,
    ansprechpartner text,
    calc_km_satz numeric(8,2),
    benachrichtigung_chef_email text,
    benachrichtigung_dispo_email text,
    zahlungswarnung_aktiv boolean DEFAULT true NOT NULL,
    zahlungswarnung_tage integer DEFAULT 3 NOT NULL,
    dokument_layout jsonb,
    bank2_name text,
    bank2_iban text,
    bank2_bic text,
    steuer_zusatz_label text,
    steuer_zusatz_nr text,
    mail_absender jsonb,
    default_zahlungsziel_tage integer DEFAULT 14,
    default_zahlungstext text,
    default_skonto_prozent numeric(5,2) DEFAULT 0,
    default_skonto_tage integer DEFAULT 0,
    angebotstext_gewerblich text,
    angebotstext_privat text,
    ab_begleittext text,
    ab_hinweis_diebstahl text,
    ab_hinweis_parabolspiegel text,
    ab_grussformel text,
    lieferschein_begleittext text,
    belegvorlagen jsonb,
    zahlungsbedingungen jsonb,
    bieterprofil jsonb,
    fax text,
    handelsregister text,
    geschaeftsfuehrer text,
    angebot_haltefrist_tage integer,
    angebot_erinnerung_tage integer,
    absagegruende jsonb,
    branchen jsonb,
    ki_aktiv boolean,
    kostensaetze jsonb,
    bonitaet_einstellungen jsonb,
    externe_dienste jsonb,
    sichtbarkeit jsonb,
    erechnung_ueber_grenze boolean,
    CONSTRAINT company_settings_default_skonto_prozent_check CHECK (((default_skonto_prozent >= (0)::numeric) AND (default_skonto_prozent <= (20)::numeric))),
    CONSTRAINT company_settings_default_skonto_tage_check CHECK (((default_skonto_tage >= 0) AND (default_skonto_tage <= 60))),
    CONSTRAINT company_settings_default_zahlungsziel_tage_check CHECK (((default_zahlungsziel_tage >= 0) AND (default_zahlungsziel_tage <= 120))),
    CONSTRAINT company_settings_zahlungswarnung_tage_check CHECK (((zahlungswarnung_tage >= 0) AND (zahlungswarnung_tage <= 30)))
);

--
-- Name: COLUMN company_settings.mahnung_pauschale; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.company_settings.mahnung_pauschale IS 'Pauschale je Mahnung in Euro (§ 288 Abs. 5 BGB, B2B – angemessene Höhe, Standard 5 €).';

--
-- Name: COLUMN company_settings.mahnung_verzugszinssatz; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.company_settings.mahnung_verzugszinssatz IS 'Verzugszinssatz % p.a. = Basiszinssatz (§ 247 BGB) + 9 Prozentpunkte (B2B, § 288 Abs. 2 BGB). Ändert sich zum 1.1./1.7. – bitte halbjährlich in den Firmeneinstellungen aktualisieren.';

--
-- Name: COLUMN company_settings.calc_festpreis_pro_m2; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.company_settings.calc_festpreis_pro_m2 IS 'Optionaler Festpreis pro m2 fuer den Festpreis-Modus im Aufmaß (Schritt 6). Leer = KI-Kalkulation bleibt Standard.';

--
-- Name: COLUMN company_settings.tour_standort_erfassen; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.company_settings.tour_standort_erfassen IS 'true = Standort bei Touren erfassen (Standard); false = nur Uhrzeiten.';

--
-- Name: COLUMN company_settings.lv_firmenwerte; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.company_settings.lv_firmenwerte IS 'LV-Dialog: Firmenwerte (Stundensaetze, Mietsatz, Zuschlag, Standzeit, MwSt. ...) als JSON.';

--
-- Name: COLUMN company_settings.lv_standardpreise; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.company_settings.lv_standardpreise IS 'LV: Standardpreise je Position, JSON {Positionsanfang: {ep, epJeWoche}}.';

--
-- Name: COLUMN company_settings.ki_aktiv; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.company_settings.ki_aktiv IS 'KI-Funktionen des Betriebs: true oder leer = an, false = aus (keine Anfrage an KI-Dienste).';

--
-- Name: customer_contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_contacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    name text NOT NULL,
    bezeichnung text,
    email text,
    phone text,
    is_primary boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    mobil text,
    anrede text,
    notiz text,
    zustaendig_fuer text[] DEFAULT '{}'::text[] NOT NULL
);

--
-- Name: TABLE customer_contacts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.customer_contacts IS 'Mehrere Ansprechpartner pro Kunde (die customers-Tabelle selbst hat nur ein einzelnes Kontaktfeld für den Hauptkontakt).';

--
-- Name: customer_emails; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_emails (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    email_account_id uuid NOT NULL,
    imap_uid bigint NOT NULL,
    imap_mailbox text NOT NULL,
    richtung text NOT NULL,
    betreff text,
    von text,
    an text,
    datum timestamp with time zone,
    text text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customer_emails_richtung_check CHECK ((richtung = ANY (ARRAY['eingehend'::text, 'ausgehend'::text])))
);

--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    name text NOT NULL,
    contact_person text,
    email text,
    phone text,
    street text,
    zip text,
    city text,
    notes text,
    is_active boolean DEFAULT true,
    datev_konto text,
    alt_nummer text,
    kundentyp text DEFAULT 'gewerblich'::text NOT NULL,
    ust_id text,
    leitweg_id text,
    bauleister_nachweis_bis date,
    preis_modus text DEFAULT 'standard'::text NOT NULL,
    festpreis_m2 numeric(10,2),
    festpreis_pauschale numeric(12,2),
    fahrt_nach_km boolean DEFAULT false NOT NULL,
    fahrt_satz_pro_km numeric(8,2),
    land text,
    kundenart text DEFAULT 'bau'::text NOT NULL,
    kundennummer text,
    zahlungsbedingung_id text,
    mobil text,
    webseite text,
    branche text,
    anrede text,
    auftraggeberart text,
    hausnummer text,
    adresszusatz text,
    bundesland text,
    rechnungs_email text,
    kundenkategorie text,
    bewertung text,
    kreditlimit numeric(12,2),
    vorkasse boolean DEFAULT false NOT NULL,
    pdf_zustimmung_am date,
    CONSTRAINT customers_auftraggeberart_check CHECK (((auftraggeberart IS NULL) OR (auftraggeberart = ANY (ARRAY['unternehmen'::text, 'einzelunternehmer'::text, 'privatperson'::text, 'oeffentlich'::text, 'sonstige'::text])))),
    CONSTRAINT customers_festpreis_positiv_check CHECK ((((festpreis_m2 IS NULL) OR (festpreis_m2 >= (0)::numeric)) AND ((festpreis_pauschale IS NULL) OR (festpreis_pauschale >= (0)::numeric)) AND ((fahrt_satz_pro_km IS NULL) OR (fahrt_satz_pro_km >= (0)::numeric)))),
    CONSTRAINT customers_kundenart_check CHECK ((kundenart = ANY (ARRAY['bau'::text, 'material'::text, 'beides'::text]))),
    CONSTRAINT customers_kundentyp_check CHECK ((kundentyp = ANY (ARRAY['gewerblich'::text, 'privat'::text]))),
    CONSTRAINT customers_preis_modus_check CHECK ((preis_modus = ANY (ARRAY['standard'::text, 'festpreis_m2'::text, 'festpreis_pauschale'::text])))
);

--
-- Name: COLUMN customers.datev_konto; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.customers.datev_konto IS 'Optionale DATEV-Einzeldebitorenkontonummer (vom Steuerberater vergeben). Leer = Buchung läuft weiter über das Sammeldebitorenkonto im DATEV-Export.';

--
-- Name: datenblaetter; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.datenblaetter (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    bezeichnung text NOT NULL,
    file_name text NOT NULL,
    storage_path text NOT NULL,
    groesse_bytes bigint,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    art text DEFAULT 'datenblatt'::text NOT NULL,
    CONSTRAINT datenblaetter_art_check CHECK ((art = ANY (ARRAY['datenblatt'::text, 'anleitung'::text])))
);

--
-- Name: delivery_note_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_note_counters (
    year integer NOT NULL,
    last_number integer DEFAULT 0 NOT NULL
);

--
-- Name: delivery_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    ls_number text NOT NULL,
    project_id uuid,
    customer_id uuid,
    customer_name text NOT NULL,
    customer_address text,
    type text NOT NULL,
    performed_date date DEFAULT CURRENT_DATE NOT NULL,
    materials jsonb DEFAULT '[]'::jsonb NOT NULL,
    notes text,
    signed_by_name text,
    signature_data_url text,
    company_snapshot jsonb,
    signed_at timestamp with time zone,
    CONSTRAINT delivery_notes_type_check CHECK ((type = ANY (ARRAY['aufbau'::text, 'abbau'::text])))
);

--
-- Name: TABLE delivery_notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.delivery_notes IS 'Lieferscheine: bestätigen Auf-/Abbau vor der Rechnungsstellung, mit Materialliste und optionaler Kundenunterschrift.';

--
-- Name: demo_ip_sperre; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.demo_ip_sperre (
    ip text NOT NULL,
    first_login_at timestamp with time zone DEFAULT now()
);

--
-- Name: TABLE demo_ip_sperre; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.demo_ip_sperre IS 'Demo-Gate: pro Internet-Anschluss (IP) nur ein Demo-Login. first_login_at nur zur Nachvollziehbarkeit.';

--
-- Name: dispo_aenderungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dispo_aenderungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    einsatz_id uuid,
    project_id uuid,
    aktion text NOT NULL,
    alt jsonb,
    neu jsonb,
    grund text,
    user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: dispo_aufgaben; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dispo_aufgaben (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid,
    einsatz_id uuid,
    art text DEFAULT 'meldung'::text NOT NULL,
    text text NOT NULL,
    status text DEFAULT 'offen'::text NOT NULL,
    gemeldet_von uuid,
    erledigt_von uuid,
    erledigt_am timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dispo_aufgaben_art_check CHECK ((art = ANY (ARRAY['meldung'::text, 'hindernis'::text, 'nachbestellung'::text, 'umplanung'::text, 'sonstiges'::text]))),
    CONSTRAINT dispo_aufgaben_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'in_arbeit'::text, 'erledigt'::text])))
);

--
-- Name: dispo_ausnahmen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dispo_ausnahmen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    einsatz_id uuid,
    regel text NOT NULL,
    begruendung text NOT NULL,
    user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: dispo_einsaetze; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dispo_einsaetze (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    art text DEFAULT 'aufbau'::text NOT NULL,
    datum date NOT NULL,
    start_zeit time without time zone,
    ende_zeit time without time zone,
    status text DEFAULT 'geplant'::text NOT NULL,
    tour_id uuid,
    kolonne_id uuid,
    hindernis text,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    arbeitsauftrags_nr text,
    CONSTRAINT dispo_einsaetze_art_check CHECK ((art = ANY (ARRAY['aufbau'::text, 'abbau'::text, 'umbau'::text, 'lieferung'::text, 'abholung'::text, 'service'::text, 'aufmass'::text, 'sonstiges'::text]))),
    CONSTRAINT dispo_einsaetze_status_check CHECK ((status = ANY (ARRAY['geplant'::text, 'bestaetigt'::text, 'unterwegs'::text, 'vor_ort'::text, 'erledigt'::text, 'verschoben'::text, 'abgesagt'::text])))
);

--
-- Name: dispo_einsatz_ressourcen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dispo_einsatz_ressourcen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    einsatz_id uuid NOT NULL,
    typ text NOT NULL,
    employee_id uuid,
    vehicle_id uuid,
    geraet text,
    rolle text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dispo_einsatz_ressourcen_typ_check CHECK ((typ = ANY (ARRAY['mitarbeiter'::text, 'fahrzeug'::text, 'geraet'::text]))),
    CONSTRAINT dispo_ressource_passt CHECK ((((typ = 'mitarbeiter'::text) AND (employee_id IS NOT NULL)) OR ((typ = 'fahrzeug'::text) AND (vehicle_id IS NOT NULL)) OR ((typ = 'geraet'::text) AND (geraet IS NOT NULL))))
);

--
-- Name: dispo_materialbewegungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dispo_materialbewegungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    einsatz_id uuid NOT NULL,
    inventory_id uuid NOT NULL,
    menge integer NOT NULL,
    richtung text NOT NULL,
    status text DEFAULT 'geplant'::text NOT NULL,
    bestaetigt_am timestamp with time zone,
    bestaetigt_von uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dispo_materialbewegungen_menge_check CHECK ((menge > 0)),
    CONSTRAINT dispo_materialbewegungen_richtung_check CHECK ((richtung = ANY (ARRAY['zur_baustelle'::text, 'von_baustelle'::text, 'umlagerung'::text]))),
    CONSTRAINT dispo_materialbewegungen_status_check CHECK ((status = ANY (ARRAY['geplant'::text, 'verladen'::text, 'unterwegs'::text, 'geliefert'::text, 'zurueck_bestaetigt'::text, 'storniert'::text])))
);

--
-- Name: dispo_sperren; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dispo_sperren (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    vehicle_id uuid,
    geraet text,
    von date NOT NULL,
    bis date NOT NULL,
    grund text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    employee_id uuid,
    von_zeit text,
    bis_zeit text,
    CONSTRAINT dispo_sperre_zeitraum CHECK ((bis >= von)),
    CONSTRAINT dispo_sperre_ziel CHECK (((vehicle_id IS NOT NULL) OR (geraet IS NOT NULL) OR (employee_id IS NOT NULL)))
);

--
-- Name: dokument_vorlagen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dokument_vorlagen (
    art text NOT NULL,
    inhalt text DEFAULT ''::text NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dokument_vorlagen_art_check CHECK ((art = ANY (ARRAY['arbeitsvertrag_befristet'::text, 'arbeitsvertrag_unbefristet'::text, 'unterweisung'::text, 'kuendigung'::text, 'arbeitgeberdarlehen'::text, 'abmahnung'::text, 'anlage_arbeitsvertrag'::text]))),
    CONSTRAINT dokument_vorlagen_inhalt_check CHECK ((char_length(inhalt) <= 60000))
);

--
-- Name: drivers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.drivers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    profile_id uuid,
    name text NOT NULL,
    phone text,
    license_class text DEFAULT 'C'::text,
    license_expires date,
    status text DEFAULT 'available'::text,
    current_vehicle_id uuid,
    is_active boolean DEFAULT true,
    employee_id uuid
);

--
-- Name: eingangsrechnungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eingangsrechnungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    lieferant text NOT NULL,
    subcontractor_id uuid,
    art text DEFAULT 'material'::text NOT NULL,
    rechnungsnummer text,
    rechnungsdatum date,
    faellig_am date,
    netto numeric(12,2) NOT NULL,
    ust_satz numeric(5,2) DEFAULT 19 NOT NULL,
    ust_betrag numeric(12,2) DEFAULT 0 NOT NULL,
    brutto numeric(12,2) NOT NULL,
    status text DEFAULT 'offen'::text NOT NULL,
    bezahlt_am date,
    notiz text,
    storage_path text,
    file_name text,
    file_type text,
    size_bytes bigint,
    bestaetigt_am timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    iban text,
    leistungsdatum date,
    kundennummer text,
    positionen jsonb,
    CONSTRAINT eingangsrechnungen_art_check CHECK ((art = ANY (ARRAY['nachunternehmer'::text, 'material'::text, 'sonstiges'::text]))),
    CONSTRAINT eingangsrechnungen_brutto_check CHECK ((brutto >= (0)::numeric)),
    CONSTRAINT eingangsrechnungen_netto_check CHECK ((netto >= (0)::numeric)),
    CONSTRAINT eingangsrechnungen_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'bezahlt'::text]))),
    CONSTRAINT eingangsrechnungen_ust_betrag_check CHECK ((ust_betrag >= (0)::numeric)),
    CONSTRAINT eingangsrechnungen_ust_satz_check CHECK (((ust_satz >= (0)::numeric) AND (ust_satz <= (100)::numeric)))
);

--
-- Name: email_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid,
    bezeichnung text,
    email_address text NOT NULL,
    imap_host text,
    imap_port integer,
    imap_secure boolean DEFAULT true NOT NULL,
    smtp_host text,
    smtp_port integer,
    smtp_secure boolean DEFAULT true NOT NULL,
    encrypted_password text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    provider text DEFAULT 'imap'::text NOT NULL,
    ms_refresh_token text,
    CONSTRAINT email_accounts_provider_check CHECK ((provider = ANY (ARRAY['imap'::text, 'microsoft'::text])))
);

--
-- Name: email_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid,
    invoice_number text,
    type text NOT NULL,
    to_email text NOT NULL,
    subject text NOT NULL,
    resend_id text,
    sent_at timestamp with time zone DEFAULT now(),
    body_html text,
    attachment_path text,
    attachment_name text,
    customer_id uuid,
    sent_by uuid,
    sent_from text,
    richtung text,
    gegenseite text,
    text_inhalt text,
    CONSTRAINT email_log_richtung_check CHECK (((richtung IS NULL) OR (richtung = ANY (ARRAY['gesendet'::text, 'erhalten'::text])))),
    CONSTRAINT email_log_type_check CHECK ((type = ANY (ARRAY['angebot'::text, 'rechnung'::text, 'mahnung'::text, 'frei'::text, 'abgelegt'::text])))
);

--
-- Name: TABLE email_log; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.email_log IS 'Protokoll ausgehender E-Mails (Angebot/Rechnung/Mahnung) pro Projekt. Nur Versand, keine eingehenden Antworten.';

--
-- Name: COLUMN email_log.customer_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.email_log.customer_id IS 'Kunde, zu dem die Mail gehört (Anzeige im Kunden-Reiter E-Mails).';

--
-- Name: COLUMN email_log.sent_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.email_log.sent_by IS 'Nutzer, der die Mail ausgelöst hat.';

--
-- Name: COLUMN email_log.sent_from; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.email_log.sent_from IS 'Absender-Adresse bzw. Weg (z. B. Resend oder eigenes Postfach).';

--
-- Name: employee_akte_info; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_akte_info (
    employee_id uuid NOT NULL,
    probezeit_monate smallint,
    kuendigung_am date,
    kuendigung_durch text,
    beendigung_zum date,
    kuendigung_notiz text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_akte_info_kuendigung_durch_check CHECK ((kuendigung_durch = ANY (ARRAY['arbeitgeber'::text, 'arbeitnehmer'::text, 'aufhebung'::text]))),
    CONSTRAINT employee_akte_info_probezeit_monate_check CHECK (((probezeit_monate >= 1) AND (probezeit_monate <= 12)))
);

--
-- Name: employee_darlehen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_darlehen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    bezeichnung text,
    start_datum date NOT NULL,
    start_betrag numeric(10,2) NOT NULL,
    zinssatz numeric(5,2) DEFAULT 0 NOT NULL,
    rate numeric(10,2) DEFAULT 0 NOT NULL,
    rate_ab text NOT NULL,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_darlehen_rate_ab_check CHECK ((rate_ab ~ '^\d{4}-(0[1-9]|1[0-2])$'::text)),
    CONSTRAINT employee_darlehen_rate_check CHECK (((rate >= (0)::numeric) AND (rate <= (1000000)::numeric))),
    CONSTRAINT employee_darlehen_start_betrag_check CHECK (((start_betrag > (0)::numeric) AND (start_betrag <= (1000000)::numeric))),
    CONSTRAINT employee_darlehen_zinssatz_check CHECK (((zinssatz >= (0)::numeric) AND (zinssatz <= (25)::numeric)))
);

--
-- Name: employee_darlehen_ereignisse; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_darlehen_ereignisse (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    darlehen_id uuid NOT NULL,
    art text NOT NULL,
    datum date NOT NULL,
    wert numeric(10,2) NOT NULL,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_darlehen_ereignisse_art_check CHECK ((art = ANY (ARRAY['aufstockung'::text, 'sondertilgung'::text, 'rate'::text, 'zinssatz'::text, 'aussetzung'::text]))),
    CONSTRAINT employee_darlehen_ereignisse_wert_check CHECK (((wert >= (0)::numeric) AND (wert <= (1000000)::numeric)))
);

--
-- Name: employee_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    kategorie text NOT NULL,
    bezeichnung text NOT NULL,
    ausgestellt_am date,
    gueltig_bis date,
    file_path text,
    file_name text,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    gutschein_code text,
    gruss text,
    sichtbar_ab date,
    fuer_mitarbeiter boolean DEFAULT false NOT NULL,
    CONSTRAINT employee_documents_kategorie_check CHECK ((kategorie = ANY (ARRAY['personalien'::text, 'lehrgang'::text, 'g_untersuchung'::text, 'fuehrerschein'::text, 'sonstiges'::text, 'vertrag'::text, 'unterweisung'::text, 'geschenk'::text, 'a1'::text, 'sachbezug'::text])))
);

--
-- Name: employee_erstellte_dokumente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_erstellte_dokumente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    art text NOT NULL,
    titel text NOT NULL,
    inhalt text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    fuer_mitarbeiter boolean DEFAULT false NOT NULL,
    gesendet_am timestamp with time zone,
    unterschrift_noetig boolean DEFAULT false NOT NULL,
    unterschrieben_am timestamp with time zone,
    unterschrift text,
    unterschrift_hash text,
    unterschrieben_von uuid,
    CONSTRAINT employee_erstellte_dokumente_art_check CHECK ((art = ANY (ARRAY['arbeitsvertrag_befristet'::text, 'arbeitsvertrag_unbefristet'::text, 'unterweisung'::text, 'kuendigung'::text, 'arbeitgeberdarlehen'::text, 'abmahnung'::text, 'anlage_arbeitsvertrag'::text]))),
    CONSTRAINT employee_erstellte_dokumente_inhalt_check CHECK ((char_length(inhalt) <= 60000)),
    CONSTRAINT employee_erstellte_dokumente_titel_check CHECK (((char_length(titel) >= 1) AND (char_length(titel) <= 200)))
);

--
-- Name: employee_fahrtgeld; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_fahrtgeld (
    employee_id uuid NOT NULL,
    aktiv boolean DEFAULT false NOT NULL,
    hin_rueck boolean DEFAULT true NOT NULL,
    entfernung_km numeric(7,1),
    entfernung_manuell boolean DEFAULT false NOT NULL,
    berechnet_aus text,
    berechnet_am timestamp with time zone,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_fahrtgeld_entfernung_km_check CHECK (((entfernung_km IS NULL) OR ((entfernung_km >= (0)::numeric) AND (entfernung_km <= (1000)::numeric))))
);

--
-- Name: employee_konditionen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_konditionen (
    employee_id uuid NOT NULL,
    kuendigungsfrist text,
    probezeit_ende date,
    notiz text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: employee_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    text text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_notes_text_check CHECK (((char_length(text) >= 1) AND (char_length(text) <= 4000)))
);

--
-- Name: employee_personal; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_personal (
    employee_id uuid NOT NULL,
    geburtsname text,
    geburtsdatum date,
    geburtsort text,
    staatsangehoerigkeit text,
    strasse text,
    plz text,
    ort text,
    telefon_privat text,
    notfall_name text,
    notfall_telefon text,
    sv_nummer text,
    steuer_id text,
    steuerklasse smallint,
    kinderfreibetraege numeric(3,1),
    konfession text,
    krankenkasse text,
    iban text,
    bic text,
    eintrittsdatum date,
    austrittsdatum date,
    beschaeftigungsart text,
    taetigkeit text,
    notiz text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    land text,
    ausweisart text,
    ausweis_gueltig_bis date,
    reisepass_gueltig_bis date,
    kostenstelle text,
    CONSTRAINT employee_personal_ausweisart_check CHECK ((ausweisart = ANY (ARRAY['personalausweis'::text, 'reisepass'::text, 'aufenthaltstitel'::text, 'duldung'::text]))),
    CONSTRAINT employee_personal_beschaeftigungsart_check CHECK ((beschaeftigungsart = ANY (ARRAY['vollzeit'::text, 'teilzeit'::text, 'minijob'::text, 'aushilfe'::text, 'azubi'::text]))),
    CONSTRAINT employee_personal_kinderfreibetraege_check CHECK ((kinderfreibetraege >= (0)::numeric)),
    CONSTRAINT employee_personal_konfession_check CHECK ((konfession = ANY (ARRAY['keine'::text, 'ev'::text, 'rk'::text, 'sonstige'::text]))),
    CONSTRAINT employee_personal_kostenstelle_check CHECK (((kostenstelle IS NULL) OR (kostenstelle = ANY (ARRAY['buero'::text, 'lager'::text])))),
    CONSTRAINT employee_personal_steuerklasse_check CHECK (((steuerklasse >= 1) AND (steuerklasse <= 6)))
);

--
-- Name: employee_pfaendungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_pfaendungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    glaeubiger text NOT NULL,
    aktenzeichen text,
    rang integer DEFAULT 1 NOT NULL,
    unterhaltspersonen integer DEFAULT 0 NOT NULL,
    gueltig_ab date NOT NULL,
    gueltig_bis date,
    forderung_offen numeric(12,2),
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_pfaendungen_check CHECK (((gueltig_bis IS NULL) OR (gueltig_bis >= gueltig_ab))),
    CONSTRAINT employee_pfaendungen_forderung_offen_check CHECK (((forderung_offen IS NULL) OR (forderung_offen >= (0)::numeric))),
    CONSTRAINT employee_pfaendungen_rang_check CHECK ((rang >= 1)),
    CONSTRAINT employee_pfaendungen_unterhaltspersonen_check CHECK (((unterhaltspersonen >= 0) AND (unterhaltspersonen <= 5)))
);

--
-- Name: employee_sachbezuege; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_sachbezuege (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    bezeichnung text NOT NULL,
    betrag numeric(10,2) NOT NULL,
    ab_monat text NOT NULL,
    bis_monat text,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_sachbezuege_ab_monat_check CHECK ((ab_monat ~ '^\d{4}-\d{2}$'::text)),
    CONSTRAINT employee_sachbezuege_betrag_check CHECK ((betrag > (0)::numeric)),
    CONSTRAINT employee_sachbezuege_bis_monat_check CHECK (((bis_monat IS NULL) OR (bis_monat ~ '^\d{4}-\d{2}$'::text)))
);

--
-- Name: employee_skills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_skills (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    employee_id uuid NOT NULL,
    skill_name text NOT NULL,
    level text DEFAULT 'basic'::text,
    certified_until date,
    certificate_number text
);

--
-- Name: employee_sonderzahlungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_sonderzahlungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    art text NOT NULL,
    bezeichnung text,
    betrag numeric(10,2),
    monat text NOT NULL,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    menge numeric(10,2),
    satz numeric(8,4),
    CONSTRAINT employee_sonderzahlungen_betrag_check CHECK (((betrag IS NULL) OR (betrag > (0)::numeric))),
    CONSTRAINT employee_sonderzahlungen_monat_check CHECK ((monat ~ '^\d{4}-\d{2}$'::text))
);

--
-- Name: employee_urlaubsanspruch; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_urlaubsanspruch (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    tage_pro_jahr numeric(4,1) NOT NULL,
    gueltig_ab date NOT NULL,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_urlaubsanspruch_tage_pro_jahr_check CHECK (((tage_pro_jahr > (0)::numeric) AND (tage_pro_jahr <= (90)::numeric)))
);

--
-- Name: employee_urlaubsuebertrag; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_urlaubsuebertrag (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    jahr integer NOT NULL,
    tage numeric(5,1) NOT NULL,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_urlaubsuebertrag_jahr_check CHECK (((jahr >= 2000) AND (jahr <= 2100))),
    CONSTRAINT employee_urlaubsuebertrag_tage_check CHECK (((tage >= (0)::numeric) AND (tage <= (90)::numeric)))
);

--
-- Name: employee_wages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_wages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    stundenlohn numeric(8,2),
    gueltig_ab date NOT NULL,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    lohnart text DEFAULT 'stunde'::text NOT NULL,
    monatsgehalt numeric(10,2),
    CONSTRAINT employee_wages_lohnart_check CHECK ((((lohnart = 'stunde'::text) AND (stundenlohn IS NOT NULL) AND (monatsgehalt IS NULL)) OR ((lohnart = 'gehalt'::text) AND (monatsgehalt IS NOT NULL) AND (monatsgehalt > (0)::numeric) AND (monatsgehalt <= (100000)::numeric) AND (stundenlohn IS NULL)))),
    CONSTRAINT employee_wages_stundenlohn_check CHECK (((stundenlohn > (0)::numeric) AND (stundenlohn <= (500)::numeric)))
);

--
-- Name: employees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    first_name text NOT NULL,
    last_name text NOT NULL,
    email text,
    phone text,
    role text DEFAULT 'monteur'::text NOT NULL,
    status text DEFAULT 'active'::text,
    weekly_hours integer DEFAULT 40,
    hourly_rate numeric(10,2) DEFAULT 0,
    drivers_license text,
    license_expires date,
    home_address text,
    home_lat numeric(10,8),
    home_lng numeric(11,8),
    notes text,
    created_by uuid,
    updated_by uuid,
    user_id uuid,
    kolonne_id uuid,
    fuehrerschein_klassen text[] DEFAULT '{}'::text[],
    zeitkonto_ab date,
    befaehigte_person boolean DEFAULT false NOT NULL,
    personalnummer text,
    fahrerkarte_gueltig_bis date,
    fahrerkarte_nummer text,
    fuehrerschein_module_gueltig_bis date,
    tages_soll jsonb
);

--
-- Name: COLUMN employees.fuehrerschein_klassen; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.employees.fuehrerschein_klassen IS 'Führerschein-Klassen des Mitarbeiters, z.B. {B,BE,C1}, fuer Fahrzeug-Berechtigungspruefung';

--
-- Name: externe_anfragen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.externe_anfragen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    nummer text,
    zugang_id uuid,
    customer_id uuid,
    absender_name text NOT NULL,
    absender_firma text,
    absender_email text,
    absender_telefon text,
    baustelle_name text,
    baustelle_adresse text,
    land text,
    wunschtermin text,
    beschreibung text,
    status text DEFAULT 'entwurf'::text NOT NULL,
    eingereicht_am timestamp with time zone,
    interne_notiz text,
    uebernahme_gestartet_am timestamp with time zone,
    uebernommen_art text,
    uebernommen_customer_id uuid,
    uebernommen_project_id uuid,
    uebernommen_von uuid,
    uebernommen_am timestamp with time zone,
    benachrichtigt_am timestamp with time zone,
    benachrichtigung_fehler text,
    benachrichtigung_versuche integer DEFAULT 0 NOT NULL,
    abgabedatum date,
    abgabe_uhrzeit text,
    abgabe_erinnerungen jsonb DEFAULT '{}'::jsonb NOT NULL,
    nachreich_code text
);

--
-- Name: externe_anfragen_dateien; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.externe_anfragen_dateien (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    anfrage_id uuid NOT NULL,
    dateiname text NOT NULL,
    mime text,
    groesse bigint,
    storage_path text NOT NULL,
    geprueft boolean DEFAULT false NOT NULL
);

--
-- Name: externe_anfragen_protokoll; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.externe_anfragen_protokoll (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    zeitpunkt timestamp with time zone DEFAULT now() NOT NULL,
    anfrage_id uuid NOT NULL,
    benutzer_id uuid,
    benutzer_name text,
    aktion text NOT NULL,
    von_status text,
    nach_status text,
    text text
);

--
-- Name: fahrzeug_dokumente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fahrzeug_dokumente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fahrzeug_id uuid NOT NULL,
    frist_id uuid,
    file_name text NOT NULL,
    file_type text DEFAULT ''::text NOT NULL,
    size_bytes bigint DEFAULT 0 NOT NULL,
    storage_path text NOT NULL,
    bestaetigt_am timestamp with time zone,
    uploaded_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    art text,
    CONSTRAINT fahrzeug_dokumente_art_check CHECK (((art IS NULL) OR (art = ANY (ARRAY['vertrag'::text, 'versicherung'::text]))))
);

--
-- Name: fahrzeug_fristen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fahrzeug_fristen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fahrzeug_id uuid NOT NULL,
    art text NOT NULL,
    bezeichnung text DEFAULT ''::text NOT NULL,
    letzte_pruefung date,
    intervall_monate integer,
    faellig_am date NOT NULL,
    notiz text DEFAULT ''::text NOT NULL,
    erinnerung_fuer date,
    erinnerung_t14 date,
    erinnerung_t7 date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    erinnerung_t30 date,
    termin_datum date,
    termin_uhrzeit text,
    termin_ort text,
    termin_fahrer_id uuid,
    termin_sperre_id uuid,
    termin_fahrer_aufgabe_id uuid,
    termin_modus text,
    termin_wartezeit_min integer,
    termin_abholung date,
    termin_fahrer_sperre_id uuid,
    CONSTRAINT fahrzeug_fristen_intervall_monate_check CHECK (((intervall_monate IS NULL) OR ((intervall_monate >= 1) AND (intervall_monate <= 120))))
);

--
-- Name: fahrzeuge; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fahrzeuge (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kennzeichen text NOT NULL,
    bezeichnung text DEFAULT ''::text NOT NULL,
    art text DEFAULT 'lkw'::text NOT NULL,
    gesamtgewicht_kg integer,
    erstzulassung date,
    notiz text DEFAULT ''::text NOT NULL,
    aktiv boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kategorie text DEFAULT 'fahrzeug'::text NOT NULL,
    CONSTRAINT fahrzeuge_kategorie_check CHECK ((kategorie = ANY (ARRAY['fahrzeug'::text, 'geraet'::text, 'mitarbeiter'::text, 'betrieb'::text, 'material'::text])))
);

--
-- Name: faktura_idempotenz; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.faktura_idempotenz (
    schluessel text NOT NULL,
    art text NOT NULL,
    status text DEFAULT 'laeuft'::text NOT NULL,
    antwort jsonb,
    http_status integer,
    erstellt_am timestamp with time zone DEFAULT now() NOT NULL,
    aktualisiert_am timestamp with time zone DEFAULT now() NOT NULL,
    nutzdaten_hash text,
    lease_bis timestamp with time zone,
    invoice_id uuid,
    versuche integer DEFAULT 1 NOT NULL,
    herkunft text,
    CONSTRAINT faktura_idempotenz_status_check CHECK ((status = ANY (ARRAY['laeuft'::text, 'angelegt'::text, 'fertig'::text])))
);

--
-- Name: faktura_migration_protokoll; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.faktura_migration_protokoll (
    id bigint NOT NULL,
    phase text NOT NULL,
    aktion text NOT NULL,
    anzahl integer NOT NULL,
    details jsonb,
    erstellt_am timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: faktura_migration_protokoll_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.faktura_migration_protokoll_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: faktura_migration_protokoll_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.faktura_migration_protokoll_id_seq OWNED BY public.faktura_migration_protokoll.id;

--
-- Name: firmen_dokumente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.firmen_dokumente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kategorie text NOT NULL,
    bezeichnung text NOT NULL,
    aussteller text,
    ausgestellt_am date,
    gueltig_bis date,
    file_path text,
    file_name text,
    notiz text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    mitarbeiter_anzahl integer,
    mindestlohn_bestaetigt boolean,
    CONSTRAINT firmen_dokumente_kategorie_check CHECK ((kategorie = ANY (ARRAY['handelsregister'::text, 'gewerbeschein'::text, 'handwerkskarte'::text, 'freistellung'::text, 'versicherung'::text, 'krankenkasse'::text, 'bg'::text, 'soka'::text, 'lohnbuero'::text, 'erlaubnis_luxemburg'::text, 'sonstiges'::text]))),
    CONSTRAINT firmen_dokumente_mitarbeiter_anzahl_check CHECK (((mitarbeiter_anzahl IS NULL) OR ((mitarbeiter_anzahl >= 0) AND (mitarbeiter_anzahl <= 100000))))
);

--
-- Name: freie_angebote; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.freie_angebote (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nummer text NOT NULL,
    customer_id uuid,
    project_id uuid,
    objekt text,
    datum date DEFAULT CURRENT_DATE NOT NULL,
    gueltig_bis date,
    sachbearbeiter text,
    einleitung text,
    positionen jsonb DEFAULT '[]'::jsonb NOT NULL,
    schlusstext text,
    zahlungsbedingung text,
    ust_satz numeric(5,2) DEFAULT 19 NOT NULL,
    netto numeric(14,2) DEFAULT 0 NOT NULL,
    status text DEFAULT 'entwurf'::text NOT NULL,
    versendet_am timestamp with time zone,
    versendet_an text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    annahme_token text,
    annahme_ablauf timestamp with time zone,
    angenommen_am timestamp with time zone,
    angenommen_von text,
    antwort_notiz text,
    ab_nummer text,
    bestellnummer text,
    ab_erstellt_am timestamp with time zone,
    rechnungen jsonb DEFAULT '[]'::jsonb NOT NULL,
    anlage_pfad text,
    anlage_name text,
    mengen_ca boolean DEFAULT false NOT NULL,
    annahme_art text,
    annahme_durch text,
    annahme_datum date,
    annahme_notiz text,
    annahme_beleg_pfad text,
    annahme_beleg_name text,
    positionen_angebot jsonb,
    mietbedingungen boolean DEFAULT false NOT NULL,
    CONSTRAINT freie_angebote_status_check CHECK ((status = ANY (ARRAY['entwurf'::text, 'versendet'::text, 'angenommen'::text, 'abgelehnt'::text]))),
    CONSTRAINT freie_angebote_ust_satz_check CHECK (((ust_satz >= (0)::numeric) AND (ust_satz <= (30)::numeric)))
);

--
-- Name: fremd_angebote; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fremd_angebote (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    bezeichnung text NOT NULL,
    positionen jsonb DEFAULT '[]'::jsonb NOT NULL,
    hinweise jsonb DEFAULT '[]'::jsonb NOT NULL,
    aufschlag_prozent numeric(6,2) DEFAULT 0 NOT NULL,
    angebotsnummer text,
    zahlungsbedingung text,
    gueltig_bis date,
    file_path text,
    file_name text,
    status text DEFAULT 'entwurf'::text NOT NULL,
    beauftragt_am timestamp with time zone,
    freigemeldet_am timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fremd_angebote_aufschlag_prozent_check CHECK (((aufschlag_prozent >= (0)::numeric) AND (aufschlag_prozent <= (500)::numeric))),
    CONSTRAINT fremd_angebote_status_check CHECK ((status = ANY (ARRAY['entwurf'::text, 'beauftragt'::text, 'freigemeldet'::text])))
);

--
-- Name: geruest_abschnitt_ereignisse; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.geruest_abschnitt_ereignisse (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    abschnitt_id uuid NOT NULL,
    project_id uuid NOT NULL,
    von_status text,
    nach_status text NOT NULL,
    durch_name text,
    befaehigte_person text,
    notiz text,
    aushang_path text,
    aushang_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: geruest_abschnitte; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.geruest_abschnitte (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    bezeichnung text NOT NULL,
    status text DEFAULT 'in_aufbau'::text NOT NULL,
    eingeruestete_flaechen text,
    verwendungszweck text,
    geplante_arbeiten text,
    freigegeben_von text,
    freigegeben_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT geruest_abschnitte_status_check CHECK ((status = ANY (ARRAY['in_aufbau'::text, 'freigegeben'::text, 'gesperrt'::text, 'in_umbau'::text, 'im_abbau'::text, 'abgebaut'::text])))
);

--
-- Name: geruestsysteme; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.geruestsysteme (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hersteller_id uuid NOT NULL,
    schluessel text NOT NULL,
    name text NOT NULL,
    zulassungen jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: gewicht_messungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gewicht_messungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    material_id uuid NOT NULL,
    inventory_id uuid,
    messart text NOT NULL,
    gewicht_ist_kg numeric(12,3) NOT NULL,
    stueckzahl integer,
    mehrdeutig boolean DEFAULT false NOT NULL,
    gestell_id text,
    lkw_id text,
    lagerort text,
    project_id uuid,
    gemessen_am timestamp with time zone DEFAULT now() NOT NULL,
    quelle text,
    freigegeben_fuer_berechnung boolean DEFAULT false NOT NULL,
    created_by uuid,
    CONSTRAINT gewicht_messungen_gewicht_ist_kg_check CHECK ((gewicht_ist_kg > (0)::numeric)),
    CONSTRAINT gewicht_messungen_messart_check CHECK ((messart = ANY (ARRAY['einzelteil'::text, 'gestell'::text, 'lkw'::text]))),
    CONSTRAINT gewicht_messungen_stueckzahl_check CHECK (((stueckzahl IS NULL) OR (stueckzahl > 0)))
);

--
-- Name: gps_tracking; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gps_tracking (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    vehicle_id uuid,
    driver_id uuid,
    lat numeric(10,8) NOT NULL,
    lng numeric(11,8) NOT NULL,
    accuracy numeric(6,2),
    speed numeric(6,2),
    heading numeric(5,2),
    battery_level integer
);

--
-- Name: hersteller; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hersteller (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    schluessel text NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: impact_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.impact_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event text NOT NULL,
    wert numeric,
    einheit text,
    meta jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: import_laeufe; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_laeufe (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    art text NOT NULL,
    status text DEFAULT 'trockenlauf'::text NOT NULL,
    hersteller_id uuid,
    dateiname text,
    sha256 text,
    angelegt_von uuid,
    gesamt integer DEFAULT 0 NOT NULL,
    neu integer DEFAULT 0 NOT NULL,
    dubletten integer DEFAULT 0 NOT NULL,
    fehler integer DEFAULT 0 NOT NULL,
    unsicher integer DEFAULT 0 NOT NULL,
    protokoll jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT import_laeufe_art_check CHECK ((art = ANY (ARRAY['bestand'::text, 'csv'::text, 'excel'::text, 'pdf'::text]))),
    CONSTRAINT import_laeufe_status_check CHECK ((status = ANY (ARRAY['trockenlauf'::text, 'abgeschlossen'::text, 'abgebrochen'::text])))
);

--
-- Name: import_protokolle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_protokolle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    art text NOT NULL,
    quelle text,
    dateiname text,
    angelegt_von uuid,
    gesamt integer DEFAULT 0 NOT NULL,
    importiert integer DEFAULT 0 NOT NULL,
    uebersprungen integer DEFAULT 0 NOT NULL,
    fehler jsonb DEFAULT '[]'::jsonb NOT NULL,
    hinweise jsonb DEFAULT '[]'::jsonb NOT NULL
);

--
-- Name: import_zeilen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_zeilen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    import_lauf_id uuid NOT NULL,
    zeile integer NOT NULL,
    roh jsonb NOT NULL,
    ergebnis text NOT NULL,
    meldungen jsonb DEFAULT '[]'::jsonb NOT NULL,
    katalog_artikel_id uuid,
    CONSTRAINT import_zeilen_ergebnis_check CHECK ((ergebnis = ANY (ARRAY['neu'::text, 'dublette'::text, 'fehler'::text, 'unsicher'::text])))
);

--
-- Name: inventory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    sku text NOT NULL,
    name text NOT NULL,
    category text NOT NULL,
    description text,
    quantity integer DEFAULT 0 NOT NULL,
    min_stock integer DEFAULT 10 NOT NULL,
    reorder_point integer DEFAULT 20 NOT NULL,
    unit text DEFAULT 'Stk'::text NOT NULL,
    unit_price numeric(10,2) DEFAULT 0,
    supplier text,
    supplier_lead_time integer DEFAULT 7,
    location_in_warehouse text,
    barcode text,
    is_active boolean DEFAULT true,
    created_by uuid,
    updated_by uuid,
    weight_kg numeric(10,2) DEFAULT 0,
    katalog_artikel_id uuid
);

--
-- Name: inventory_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    inventory_id uuid NOT NULL,
    project_id uuid,
    type text NOT NULL,
    quantity integer NOT NULL,
    reason text,
    reference_type text,
    reference_id uuid,
    created_by uuid
);

--
-- Name: invoice_archive; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_archive (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    invoice_number text NOT NULL,
    format text NOT NULL,
    xml text NOT NULL,
    sha256 text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT invoice_archive_format_check CHECK ((format = ANY (ARRAY['zugferd'::text, 'xrechnung'::text])))
);

--
-- Name: invoice_attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    storage_path text NOT NULL,
    file_name text NOT NULL,
    file_type text NOT NULL,
    size_bytes bigint NOT NULL,
    uploaded_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    bestaetigt_am timestamp with time zone,
    position_nr integer,
    fuer_auftraggeber boolean DEFAULT false NOT NULL,
    CONSTRAINT invoice_attachments_position_nr_check CHECK (((position_nr IS NULL) OR (position_nr >= 0)))
);

--
-- Name: invoice_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_counters (
    year integer NOT NULL,
    last_number integer DEFAULT 0 NOT NULL,
    prefix text DEFAULT 'RE'::text NOT NULL
);

--
-- Name: invoice_dispatches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_dispatches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    invoice_id uuid,
    invoice_number text NOT NULL,
    customer_id uuid,
    project_id uuid,
    kind text DEFAULT 'rechnung'::text NOT NULL,
    to_email text DEFAULT ''::text NOT NULL,
    subject text DEFAULT ''::text NOT NULL,
    status text NOT NULL,
    error text,
    format text,
    dokument_hash text,
    attachment_name text,
    resend_id text,
    sent_by uuid,
    CONSTRAINT invoice_dispatches_format_check CHECK ((format = ANY (ARRAY['zugferd'::text, 'pdf'::text, 'xrechnung'::text]))),
    CONSTRAINT invoice_dispatches_kind_check CHECK ((kind = ANY (ARRAY['rechnung'::text, 'mahnung'::text]))),
    CONSTRAINT invoice_dispatches_status_check CHECK ((status = ANY (ARRAY['versendet'::text, 'fehlgeschlagen'::text])))
);

--
-- Name: invoice_drafts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_drafts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    project_id uuid,
    customer_id uuid,
    customer_name text DEFAULT ''::text NOT NULL,
    invoice_type text DEFAULT 'standard'::text NOT NULL,
    netto_vorschau numeric(12,2) DEFAULT 0 NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT invoice_drafts_invoice_type_check CHECK ((invoice_type = ANY (ARRAY['standard'::text, 'abschlag'::text, 'schluss'::text])))
);

--
-- Name: invoice_freigabe_override; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_freigabe_override (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid,
    project_id uuid,
    admin_id uuid,
    grund text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

--
-- Name: TABLE invoice_freigabe_override; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.invoice_freigabe_override IS 'Protokoll jeder Admin- oder Disponent-Überschreibung der Pflicht-Verknüpfung Prüfung/Freigabe → Rechnung (Phase 27). Jede Überschreibung braucht eine Begründung. Spalte admin_id enthält die user id der überschreibenden Person (admin oder disponent).';

--
-- Name: invoice_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    invoice_id uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    payment_date date DEFAULT CURRENT_DATE NOT NULL,
    note text,
    request_key text,
    quelle text,
    CONSTRAINT invoice_payments_amount_check CHECK ((amount > (0)::numeric))
);

--
-- Name: TABLE invoice_payments; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.invoice_payments IS 'Zahlungshistorie je Rechnung – ermöglicht mehrere Teilzahlungen nachvollziehbar zu erfassen.';

--
-- Name: invoice_pruef_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_pruef_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    label text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    revoked_at timestamp with time zone
);

--
-- Name: invoice_pruefungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_pruefungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    link_id uuid,
    entscheidung text NOT NULL,
    geprueft_von text NOT NULL,
    kommentar text,
    geprueft_am timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT invoice_pruefungen_entscheidung_check CHECK ((entscheidung = ANY (ARRAY['akzeptiert'::text, 'aenderung'::text, 'abgelehnt'::text])))
);

--
-- Name: kalender_teilnehmer; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kalender_teilnehmer (
    termin_id uuid NOT NULL,
    user_id uuid NOT NULL,
    antwort text,
    antwort_am timestamp with time zone,
    antwort_text text,
    CONSTRAINT kalender_teilnehmer_antwort_check CHECK (((antwort IS NULL) OR (antwort = ANY (ARRAY['zugesagt'::text, 'vorbehalt'::text, 'abgesagt'::text, 'andere_zeit'::text]))))
);

--
-- Name: kalender_termine; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kalender_termine (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    titel text NOT NULL,
    beschreibung text,
    ort text,
    von date NOT NULL,
    bis date NOT NULL,
    ganztaegig boolean DEFAULT true NOT NULL,
    von_zeit time without time zone,
    bis_zeit time without time zone,
    art text DEFAULT 'persoenlich'::text NOT NULL,
    project_id uuid,
    erstellt_von uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    privat boolean DEFAULT false NOT NULL,
    variante text,
    dauer_wert numeric,
    dauer_einheit text,
    regie boolean DEFAULT false NOT NULL,
    sub_name text,
    CONSTRAINT kalender_termine_art_check CHECK ((art = ANY (ARRAY['persoenlich'::text, 'betrieblich'::text]))),
    CONSTRAINT kalender_termine_beschreibung_check CHECK (((beschreibung IS NULL) OR (char_length(beschreibung) <= 4000))),
    CONSTRAINT kalender_termine_ort_check CHECK (((ort IS NULL) OR (char_length(ort) <= 200))),
    CONSTRAINT kalender_termine_titel_check CHECK (((char_length(titel) >= 1) AND (char_length(titel) <= 200))),
    CONSTRAINT kalender_termine_zeitraum CHECK ((bis >= von))
);

--
-- Name: katalog_artikel; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.katalog_artikel (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hersteller_id uuid NOT NULL,
    system_id uuid,
    dokument_id uuid,
    import_lauf_id uuid,
    artikelnummer_original text NOT NULL,
    artikelnummer_basis text NOT NULL,
    artikelnummer_suffix text,
    artikelnummer_normalisiert text NOT NULL,
    bezeichnung text,
    gruppe_original text,
    kategorie_id uuid,
    kategorie_sicherheit text DEFAULT 'unbekannt'::text NOT NULL,
    systemart text DEFAULT 'systemkomponente'::text NOT NULL,
    laenge_m numeric(10,3),
    breite_m numeric(10,3),
    hoehe_m numeric(10,3),
    durchmesser_mm numeric(10,2),
    material text,
    gewicht_referenz_kg numeric(10,3),
    gewichtsart text DEFAULT 'herstellerangabe_unklar'::text NOT NULL,
    mengeneinheit text DEFAULT 'Stk'::text NOT NULL,
    listenpreis_netto numeric(12,2),
    attribute_roh jsonb DEFAULT '{}'::jsonb NOT NULL,
    quelle_seiten integer[],
    quelle_seite_status text DEFAULT 'unbekannt'::text NOT NULL,
    pruefstatus text DEFAULT 'ungeprueft'::text NOT NULL,
    freigabestatus text DEFAULT 'nicht_freigegeben'::text NOT NULL,
    freigegeben_von uuid,
    freigegeben_am timestamp with time zone,
    aktiv boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT katalog_artikel_freigabestatus_check CHECK ((freigabestatus = ANY (ARRAY['nicht_freigegeben'::text, 'freigegeben'::text]))),
    CONSTRAINT katalog_artikel_gewicht_referenz_kg_check CHECK (((gewicht_referenz_kg IS NULL) OR (gewicht_referenz_kg > (0)::numeric))),
    CONSTRAINT katalog_artikel_gewichtsart_check CHECK ((gewichtsart = ANY (ARRAY['ca'::text, 'nenn'::text, 'ist'::text, 'herstellerangabe_unklar'::text]))),
    CONSTRAINT katalog_artikel_kategorie_sicherheit_check CHECK ((kategorie_sicherheit = ANY (ARRAY['sicher'::text, 'unsicher'::text, 'unbekannt'::text]))),
    CONSTRAINT katalog_artikel_pruefstatus_check CHECK ((pruefstatus = ANY (ARRAY['ungeprueft'::text, 'in_pruefung'::text, 'geprueft'::text, 'abgelehnt'::text]))),
    CONSTRAINT katalog_artikel_quelle_seite_status_check CHECK ((quelle_seite_status = ANY (ARRAY['eindeutig'::text, 'mehrere'::text, 'nicht_gefunden'::text, 'unbekannt'::text]))),
    CONSTRAINT katalog_artikel_systemart_check CHECK ((systemart = ANY (ARRAY['systemkomponente'::text, 'systemfreies_zubehoer'::text])))
);

--
-- Name: katalog_artikel_historie; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.katalog_artikel_historie (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    artikel_id uuid NOT NULL,
    geaendert_am timestamp with time zone DEFAULT now() NOT NULL,
    geaendert_von uuid,
    aktion text NOT NULL,
    vorher jsonb,
    nachher jsonb,
    CONSTRAINT katalog_artikel_historie_aktion_check CHECK ((aktion = ANY (ARRAY['angelegt'::text, 'geaendert'::text, 'freigegeben'::text, 'freigabe_entzogen'::text])))
);

--
-- Name: katalog_dokumente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.katalog_dokumente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hersteller_id uuid NOT NULL,
    system_id uuid,
    dateiname text NOT NULL,
    sha256 text NOT NULL,
    seiten integer,
    version text,
    version_quelle text,
    stand text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT katalog_dokumente_version_quelle_check CHECK ((version_quelle = ANY (ARRAY['dokument'::text, 'dateiname'::text, 'code'::text])))
);

--
-- Name: ki_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ki_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type text NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    project_id uuid,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    result jsonb,
    error text,
    model text,
    versuche integer DEFAULT 0 NOT NULL,
    max_versuche integer DEFAULT 3 NOT NULL,
    erstellt_von uuid,
    erstellt_am timestamp with time zone DEFAULT now() NOT NULL,
    gestartet_am timestamp with time zone,
    fertig_am timestamp with time zone,
    CONSTRAINT ki_jobs_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'processing'::text, 'done'::text, 'error'::text])))
);

--
-- Name: kolonnen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kolonnen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    bauleiter_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: TABLE kolonnen; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.kolonnen IS 'Feste Gerüstbau-Teams (Kolonnen) mit einem Bauleiter – Bauleiter sehen/verwalten nur ihre eigene Kolonne, Admin/Disposition alle.';

--
-- Name: kunden_notizen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kunden_notizen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    project_id uuid,
    kontakt_id uuid,
    art text DEFAULT 'gespraech'::text NOT NULL,
    datum timestamp with time zone DEFAULT now() NOT NULL,
    text text NOT NULL,
    verfasser_id uuid,
    verfasser_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT kunden_notizen_art_check CHECK ((art = ANY (ARRAY['telefon'::text, 'gespraech'::text, 'termin'::text, 'sonstiges'::text])))
);

--
-- Name: kunden_unterlagen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kunden_unterlagen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    bezeichnung text NOT NULL,
    file_name text NOT NULL,
    storage_path text NOT NULL,
    groesse_bytes bigint,
    fuer_mitarbeiter boolean DEFAULT false NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: lagerorte; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lagerorte (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    schluessel text NOT NULL,
    name text NOT NULL,
    typ text NOT NULL,
    parent_id uuid,
    project_id uuid,
    fahrzeug_id uuid,
    aktiv boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT lagerorte_check CHECK (((typ = 'baustelle'::text) = (project_id IS NOT NULL))),
    CONSTRAINT lagerorte_check1 CHECK (((typ = 'fahrzeug'::text) OR (fahrzeug_id IS NULL))),
    CONSTRAINT lagerorte_typ_check CHECK ((typ = ANY (ARRAY['standort'::text, 'lagerbereich'::text, 'lagerplatz'::text, 'fahrzeug'::text, 'baustelle'::text, 'werkstatt'::text, 'sperrlager'::text])))
);

--
-- Name: lead_termine; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lead_termine (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    datum date NOT NULL,
    uhrzeit text NOT NULL,
    art text NOT NULL,
    name text NOT NULL,
    firma text NOT NULL,
    email text NOT NULL,
    telefon text,
    nachricht text,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT lead_termine_art_check CHECK ((art = ANY (ARRAY['telefon'::text, 'videocall'::text])))
);

--
-- Name: leistungskatalog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leistungskatalog (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    kategorie text DEFAULT ''::text NOT NULL,
    bezeichnung text NOT NULL,
    beschreibung text,
    einheit text DEFAULT 'Stk.'::text NOT NULL,
    preis numeric(12,2),
    sortierung integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    freitext boolean DEFAULT false NOT NULL,
    artikelnummer text
);

--
-- Name: lieferanten_bestellungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lieferanten_bestellungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    lieferant text NOT NULL,
    geraet text NOT NULL,
    menge integer DEFAULT 1 NOT NULL,
    wunsch_von date NOT NULL,
    wunsch_bis date,
    hinweis text,
    status text DEFAULT 'angefragt'::text NOT NULL,
    antwort_von text,
    antwort_am timestamp with time zone,
    liefertermin date,
    geraete_nr text,
    preis_netto numeric(12,2),
    preis_einheit text,
    antwort_hinweis text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    expires_at timestamp with time zone DEFAULT (now() + '60 days'::interval) NOT NULL,
    CONSTRAINT lieferanten_bestellungen_menge_check CHECK ((menge > 0)),
    CONSTRAINT lieferanten_bestellungen_preis_einheit_check CHECK (((preis_einheit IS NULL) OR (preis_einheit = ANY (ARRAY['woche'::text, 'monat'::text, 'tag'::text, 'pauschal'::text])))),
    CONSTRAINT lieferanten_bestellungen_status_check CHECK ((status = ANY (ARRAY['angefragt'::text, 'bestaetigt'::text, 'abgelehnt'::text, 'storniert'::text])))
);

--
-- Name: lohn_saetze; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lohn_saetze (
    schluessel text NOT NULL,
    wert numeric(10,4) NOT NULL,
    gueltig_ab date NOT NULL,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT lohn_saetze_wert_check CHECK ((wert >= (0)::numeric))
);

--
-- Name: material_abschnitte; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.material_abschnitte (
    project_id uuid NOT NULL,
    abschnitte jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid
);

--
-- Name: material_kategorien; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.material_kategorien (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    schluessel text NOT NULL,
    name text NOT NULL,
    parent_id uuid,
    sortierung integer DEFAULT 0 NOT NULL
);

--
-- Name: material_rental_abrechnungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.material_rental_abrechnungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    rental_id uuid NOT NULL,
    von date NOT NULL,
    bis date NOT NULL,
    wochen integer NOT NULL,
    netto numeric(12,2) NOT NULL,
    invoice_id uuid,
    invoice_number text,
    CONSTRAINT material_rental_abrechnungen_check CHECK ((bis >= von)),
    CONSTRAINT material_rental_abrechnungen_wochen_check CHECK ((wochen >= 0))
);

--
-- Name: materialvermietung_nr_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.materialvermietung_nr_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: material_rentals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.material_rentals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    nummer text DEFAULT ((('MR-'::text || to_char(now(), 'YYYY'::text)) || '-'::text) || lpad((nextval('public.materialvermietung_nr_seq'::regclass))::text, 5, '0'::text)) NOT NULL,
    status text DEFAULT 'entwurf'::text NOT NULL,
    customer_id uuid,
    customer_name text NOT NULL,
    customer_address text,
    ansprechpartner text,
    mietbeginn date DEFAULT CURRENT_DATE NOT NULL,
    mietende_vorgesehen date,
    mietende_tatsaechlich date,
    lagerort_id uuid,
    uebergabe text DEFAULT 'abholung'::text NOT NULL,
    zahlungsziel_tage integer DEFAULT 14 NOT NULL,
    bemerkung text,
    tax_rate numeric(5,2) DEFAULT 19 NOT NULL,
    positions jsonb DEFAULT '[]'::jsonb NOT NULL,
    netto_vorschau numeric(12,2) DEFAULT 0 NOT NULL,
    invoice_id uuid,
    invoice_number text,
    angebot_path text,
    angeboten_am timestamp with time zone,
    aktiviert_am timestamp with time zone,
    zurueckgegeben_am timestamp with time zone,
    abgerechnet_am timestamp with time zone,
    beginn_offen boolean DEFAULT false NOT NULL,
    mietdauer_wochen integer,
    pruefung jsonb DEFAULT '{}'::jsonb NOT NULL,
    ab_nummer text,
    angebot_entscheidung text,
    angebot_entschieden_am timestamp with time zone,
    CONSTRAINT material_rentals_angebot_entscheidung_check CHECK (((angebot_entscheidung IS NULL) OR (angebot_entscheidung = ANY (ARRAY['angenommen'::text, 'abgelehnt'::text])))),
    CONSTRAINT material_rentals_customer_name_check CHECK ((length(btrim(customer_name)) > 0)),
    CONSTRAINT material_rentals_positions_check CHECK ((jsonb_typeof(positions) = 'array'::text)),
    CONSTRAINT material_rentals_pruefung_check CHECK ((jsonb_typeof(pruefung) = 'object'::text)),
    CONSTRAINT material_rentals_status_check CHECK ((status = ANY (ARRAY['entwurf'::text, 'angeboten'::text, 'aktiv'::text, 'zurueckgegeben'::text, 'abgerechnet'::text]))),
    CONSTRAINT material_rentals_tax_rate_check CHECK ((tax_rate = ANY (ARRAY[(0)::numeric, (7)::numeric, (19)::numeric]))),
    CONSTRAINT material_rentals_uebergabe_check CHECK ((uebergabe = ANY (ARRAY['abholung'::text, 'lieferung'::text]))),
    CONSTRAINT material_rentals_wochen_check CHECK (((mietdauer_wochen IS NULL) OR ((mietdauer_wochen >= 1) AND (mietdauer_wochen <= 520)))),
    CONSTRAINT material_rentals_zahlungsziel_tage_check CHECK (((zahlungsziel_tage >= 0) AND (zahlungsziel_tage <= 120)))
);

--
-- Name: materialverkauf_nr_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.materialverkauf_nr_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: material_sales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.material_sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    nummer text DEFAULT ((('MV-'::text || to_char(now(), 'YYYY'::text)) || '-'::text) || lpad((nextval('public.materialverkauf_nr_seq'::regclass))::text, 5, '0'::text)) NOT NULL,
    status text DEFAULT 'entwurf'::text NOT NULL,
    customer_id uuid,
    customer_name text NOT NULL,
    customer_address text,
    ansprechpartner text,
    verkaufsdatum date DEFAULT CURRENT_DATE NOT NULL,
    lagerort_id uuid,
    uebergabe text DEFAULT 'abholung'::text NOT NULL,
    zahlungsziel_tage integer DEFAULT 14 NOT NULL,
    bemerkung text,
    tax_rate numeric(5,2) DEFAULT 19 NOT NULL,
    positions jsonb DEFAULT '[]'::jsonb NOT NULL,
    netto numeric(12,2) DEFAULT 0 NOT NULL,
    ust numeric(12,2) DEFAULT 0 NOT NULL,
    brutto numeric(12,2) DEFAULT 0 NOT NULL,
    invoice_id uuid,
    invoice_number text,
    beleg_id uuid,
    abgerechnet_am timestamp with time zone,
    art text DEFAULT 'lager'::text NOT NULL,
    angebot_status text,
    angebot_versendet_am timestamp with time zone,
    angenommen_am timestamp with time zone,
    lieferzeit text,
    hinweise text,
    ab_nummer text,
    CONSTRAINT material_sales_angebot_status_check CHECK (((angebot_status IS NULL) OR (angebot_status = ANY (ARRAY['versendet'::text, 'angenommen'::text, 'abgelehnt'::text])))),
    CONSTRAINT material_sales_art_check CHECK ((art = ANY (ARRAY['lager'::text, 'hersteller'::text]))),
    CONSTRAINT material_sales_customer_name_check CHECK ((length(btrim(customer_name)) > 0)),
    CONSTRAINT material_sales_positions_check CHECK ((jsonb_typeof(positions) = 'array'::text)),
    CONSTRAINT material_sales_status_check CHECK ((status = ANY (ARRAY['entwurf'::text, 'abrechnung'::text, 'abgerechnet'::text]))),
    CONSTRAINT material_sales_tax_rate_check CHECK ((tax_rate = ANY (ARRAY[(0)::numeric, (7)::numeric, (19)::numeric]))),
    CONSTRAINT material_sales_uebergabe_check CHECK ((uebergabe = ANY (ARRAY['abholung'::text, 'lieferung'::text]))),
    CONSTRAINT material_sales_zahlungsziel_tage_check CHECK (((zahlungsziel_tage >= 0) AND (zahlungsziel_tage <= 120)))
);

--
-- Name: materialbeleg_nr_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.materialbeleg_nr_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: materialbeleg_positionen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.materialbeleg_positionen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    beleg_id uuid NOT NULL,
    inventory_id uuid NOT NULL,
    menge integer NOT NULL,
    von_lagerort uuid,
    von_zustand text,
    nach_lagerort uuid,
    nach_zustand text,
    bemerkung text,
    CONSTRAINT materialbeleg_positionen_menge_check CHECK ((menge > 0))
);

--
-- Name: materialbelege; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.materialbelege (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    belegnummer text NOT NULL,
    bewegungsart text NOT NULL,
    gebucht_am timestamp with time zone DEFAULT now() NOT NULL,
    gebucht_von uuid,
    project_id uuid,
    referenz_typ text,
    referenz_id uuid,
    bemerkung text,
    storno_von uuid
);

--
-- Name: miet_preisliste; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.miet_preisliste (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    art text NOT NULL,
    gruppe text NOT NULL,
    bezeichnung text NOT NULL,
    staffel jsonb DEFAULT '[]'::jsonb NOT NULL,
    sortierung integer DEFAULT 0 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT miet_preisliste_art_check CHECK ((art = ANY (ARRAY['geruest'::text, 'anlieferung'::text])))
);

--
-- Name: number_series; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.number_series (
    category text NOT NULL,
    praefix text DEFAULT ''::text NOT NULL,
    mit_jahr boolean DEFAULT true NOT NULL,
    stellen integer DEFAULT 4 NOT NULL,
    trennzeichen text DEFAULT '-'::text NOT NULL,
    jaehrlich_zuruecksetzen boolean DEFAULT true NOT NULL,
    letzte_nummer integer DEFAULT 0 NOT NULL,
    letztes_jahr integer,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT number_series_letzte_nummer_check CHECK ((letzte_nummer >= 0)),
    CONSTRAINT number_series_stellen_check CHECK (((stellen >= 1) AND (stellen <= 8))),
    CONSTRAINT number_series_trennzeichen_check CHECK (((char_length(trennzeichen) >= 0) AND (char_length(trennzeichen) <= 2)))
);

--
-- Name: nwd_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nwd_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    dateiname text NOT NULL,
    bytes bigint NOT NULL,
    status text DEFAULT 'upload'::text NOT NULL,
    stufe text,
    aps_objekt text,
    aps_urn text,
    fortschritt text,
    ergebnis_pfad text,
    ergebnis_format text,
    fehler_code text,
    fehler_text text,
    erstellt_am timestamp with time zone DEFAULT now() NOT NULL,
    gestartet_am timestamp with time zone,
    fertig_am timestamp with time zone,
    aufgeraeumt boolean DEFAULT false NOT NULL,
    CONSTRAINT nwd_jobs_status_check CHECK ((status = ANY (ARRAY['upload'::text, 'konvertierung'::text, 'speichern'::text, 'fertig'::text, 'fehler'::text])))
);

--
-- Name: payroll_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    month text NOT NULL,
    file_path text NOT NULL,
    file_name text NOT NULL,
    uploaded_by uuid,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    CONSTRAINT payroll_documents_month_check CHECK ((month ~ '^\d{4}-\d{2}$'::text))
);

--
-- Name: personal_erinnerungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.personal_erinnerungen (
    schluessel text NOT NULL,
    gueltig_bis date NOT NULL,
    gesendet_am timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: personalfragebogen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.personalfragebogen (
    employee_id uuid NOT NULL,
    status text DEFAULT 'angefordert'::text NOT NULL,
    daten jsonb DEFAULT '{}'::jsonb NOT NULL,
    buero jsonb DEFAULT '{}'::jsonb NOT NULL,
    angefordert_am timestamp with time zone DEFAULT now() NOT NULL,
    eingereicht_am timestamp with time zone,
    unterschrift text,
    unterschrift_hash text,
    unterschrieben_von uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT personalfragebogen_status_check CHECK ((status = ANY (ARRAY['angefordert'::text, 'eingereicht'::text])))
);

--
-- Name: pfaendung_grenzen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pfaendung_grenzen (
    gueltig_ab date NOT NULL,
    grundbetrag numeric(10,2) NOT NULL,
    erhoehung_erste numeric(10,2) NOT NULL,
    erhoehung_weitere numeric(10,2) NOT NULL,
    obergrenze numeric(10,2) NOT NULL,
    bemerkung text
);

--
-- Name: pfaendung_monate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pfaendung_monate (
    employee_id uuid NOT NULL,
    monat text NOT NULL,
    netto numeric(10,2) NOT NULL,
    betrag_manuell numeric(10,2),
    begruendung text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pfaendung_monate_betrag_manuell_check CHECK (((betrag_manuell IS NULL) OR (betrag_manuell >= (0)::numeric))),
    CONSTRAINT pfaendung_monate_monat_check CHECK ((monat ~ '^\d{4}-\d{2}$'::text)),
    CONSTRAINT pfaendung_monate_netto_check CHECK ((netto >= (0)::numeric))
);

--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    email text NOT NULL,
    full_name text,
    role text NOT NULL,
    company text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT profiles_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'mitarbeiter'::text, 'lager'::text, 'statiker'::text, 'tagesplan'::text])))
);

--
-- Name: project_access_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_access_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    expires_at timestamp with time zone,
    revoked_at timestamp with time zone
);

--
-- Name: TABLE project_access_tokens; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.project_access_tokens IS 'Ein nicht erratbarer Zufalls-Token pro Projekt für die Fern-Annahme des Angebots ohne Login (siehe /angebot/[token]).';

--
-- Name: project_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    employee_id uuid NOT NULL,
    rolle text,
    created_at timestamp with time zone DEFAULT now(),
    created_by uuid
);

--
-- Name: TABLE project_assignments; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.project_assignments IS 'Formale Zuordnung: welcher Mitarbeiter ist welchem Auftrag zugewiesen (bisher nur indirekt über Zeiterfassung/Touren ableitbar).';

--
-- Name: project_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    tour_stop_id uuid,
    type text NOT NULL,
    text_note text,
    photos jsonb DEFAULT '[]'::jsonb,
    status text DEFAULT 'offen'::text NOT NULL,
    employee_id uuid,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    pruefung_details jsonb,
    CONSTRAINT project_events_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'erledigt'::text]))),
    CONSTRAINT project_events_type_check CHECK ((type = ANY (ARRAY['pruefung_freigabe'::text, 'standzeit'::text, 'geruest_aenderung'::text, 'demontage'::text, 'ruecktransport'::text, 'ereignis'::text, 'sonstiges'::text])))
);

--
-- Name: TABLE project_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.project_events IS 'Dokumentations-Log für den Gerüstbau-Prozess nach dem Aufmaß: Prüfung/Freigabe, Standzeit-Änderungen, Gerüständerungen, Demontage, Rücktransport. Zugänglich für alle 5 Rollen.';

--
-- Name: COLUMN project_events.pruefung_details; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.project_events.pruefung_details IS 'Nur bei type = pruefung_freigabe: strukturierte Angaben für das Prüfprotokoll-PDF (Gerüstklasse, Mängel, Kennzeichnung, Freigabe). Form: {geruestklasse, maengel_festgestellt, maengel_text, maengel_behoben, kennzeichnung_angebracht, freigegeben, freigegeben_durch, nutzungsende_geplant}.';

--
-- Name: project_freimeldungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_freimeldungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    name text NOT NULL,
    bereich text,
    frei_ab date NOT NULL,
    bemerkung text,
    status text DEFAULT 'neu'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    bearbeitet_at timestamp with time zone,
    bearbeitet_von uuid,
    CONSTRAINT project_freimeldungen_status_check CHECK ((status = ANY (ARRAY['neu'::text, 'bestaetigt'::text, 'abgelehnt'::text])))
);

--
-- Name: project_genehmigungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_genehmigungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    art text DEFAULT 'sondernutzung'::text NOT NULL,
    behoerde text,
    aktenzeichen text,
    gueltig_von date,
    gueltig_bis date NOT NULL,
    notiz text,
    storage_path text,
    file_name text,
    file_type text,
    erledigt boolean DEFAULT false NOT NULL,
    vorgaenger_id uuid,
    erinnerungen jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid
);

--
-- Name: project_mappe_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_mappe_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    label text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    revoked_at timestamp with time zone
);

--
-- Name: TABLE project_mappe_links; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.project_mappe_links IS 'Öffentliche Links/QR-Codes auf die Baustellenmappe (siehe /baustelle/[token]). Nur Dokumente mit metadata.mappe = true, widerrufbar.';

--
-- Name: project_mappe_reiter; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_mappe_reiter (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: project_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id text,
    storage_path text NOT NULL,
    file_name text NOT NULL,
    file_type text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    uploaded_by uuid,
    session_id text,
    metadata jsonb DEFAULT '{}'::jsonb
);

--
-- Name: project_meldungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_meldungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    art text NOT NULL,
    am date,
    zum date,
    zusatz text,
    aktiv boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    beendet_at timestamp with time zone
);

--
-- Name: project_stand_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_stand_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    label text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    revoked_at timestamp with time zone
);

--
-- Name: project_statiker; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_statiker (
    project_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid
);

--
-- Name: TABLE project_statiker; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.project_statiker IS 'Freigabe: welcher Statiker-Login darf welches CAD-Projekt (nur lesend, ohne Preise) sehen.';

--
-- Name: project_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    version_number integer NOT NULL,
    name text,
    adresse text,
    data jsonb,
    created_at timestamp with time zone DEFAULT now(),
    created_by uuid,
    note text
);

--
-- Name: TABLE project_versions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.project_versions IS 'Historie früherer Stände eines Projekts (Aufmaß-Versionierung). Wird bei jeder Aktualisierung eines bestehenden Projekts automatisch vor dem Überschreiben angelegt.';

--
-- Name: project_view_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_view_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    label text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    revoked_at timestamp with time zone
);

--
-- Name: TABLE project_view_links; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.project_view_links IS 'Nur-Lese-Links auf die 3D-Ansicht eines CAD-Projekts (siehe /ansicht/[token]). Ohne Preise, mit Ablaufdatum, widerrufbar.';

--
-- Name: projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name text,
    data jsonb,
    user_id uuid DEFAULT gen_random_uuid(),
    adresse text,
    status text DEFAULT 'active'::text,
    customer_id uuid,
    alt_nummer text,
    nachtraege_version integer DEFAULT 0 NOT NULL,
    aufmass_version integer DEFAULT 0 NOT NULL,
    land text,
    dispo_phase text DEFAULT 'anfrage'::text NOT NULL,
    dispo_sonderzustand text,
    bauleiter_id uuid,
    lat double precision,
    lng double precision,
    zufahrt_max_hoehe_m numeric(4,2),
    zufahrt_max_breite_m numeric(4,2),
    zufahrt_max_laenge_m numeric(5,2),
    zufahrt_max_gewicht_t numeric(5,2),
    zufahrt_notiz text,
    bestellnummer text,
    archiviert_am timestamp with time zone,
    abgabedatum date,
    abgabe_uhrzeit text,
    abgabe_erinnerungen jsonb DEFAULT '{}'::jsonb NOT NULL,
    anlage_pfad text,
    anlage_name text,
    anlagen jsonb DEFAULT '[]'::jsonb NOT NULL,
    zuletzt_bearbeitet_von text,
    zuletzt_bearbeitet_am timestamp with time zone,
    vorkalkulation jsonb,
    CONSTRAINT projects_dispo_phase_check CHECK ((dispo_phase = ANY (ARRAY['anfrage'::text, 'angebot'::text, 'beauftragt'::text, 'aufmass'::text, 'planung'::text, 'aufbau'::text, 'standzeit'::text, 'umbau'::text, 'abbau'::text, 'abgeschlossen'::text, 'abgerechnet'::text])))
);

--
-- Name: COLUMN projects.customer_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.projects.customer_id IS 'Echte Verknüpfung zum Kundenstamm. NULL = altes Projekt vor dieser Umstellung, oder Auftrag ohne Kundenstamm-Eintrag (fällt auf Namensvergleich zurück).';

--
-- Name: projekt_lv; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projekt_lv (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    version integer NOT NULL,
    art text NOT NULL,
    titel text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'entwurf'::text NOT NULL,
    lv jsonb NOT NULL,
    summe_netto numeric(14,2) DEFAULT 0 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT projekt_lv_art_check CHECK ((art = ANY (ARRAY['auftrag'::text, 'bestellwerterhoehung'::text, 'teilabbau'::text, 'nachtrag'::text]))),
    CONSTRAINT projekt_lv_status_check CHECK ((status = ANY (ARRAY['entwurf'::text, 'gueltig'::text, 'abgerechnet'::text])))
);

--
-- Name: projekt_vermittler; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projekt_vermittler (
    project_id uuid NOT NULL,
    vermittler_id uuid NOT NULL,
    kommunikation_ueber boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: regieberichte; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.regieberichte (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    nummer text NOT NULL,
    project_id uuid NOT NULL,
    customer_id uuid,
    datum date DEFAULT CURRENT_DATE NOT NULL,
    anlass text,
    beschreibung text,
    stunden jsonb DEFAULT '[]'::jsonb NOT NULL,
    material jsonb DEFAULT '[]'::jsonb NOT NULL,
    fotos jsonb DEFAULT '[]'::jsonb NOT NULL,
    status text DEFAULT 'entwurf'::text NOT NULL,
    unterschrieben_von text,
    unterschrift text,
    unterschrieben_am timestamp with time zone,
    versendet_an text,
    versendet_am timestamp with time zone,
    zurueck_am timestamp with time zone,
    rechnung_id uuid,
    rechnung_nummer text,
    abgerechnet_am timestamp with time zone,
    erstellt_von uuid
);

--
-- Name: rwe_einsaetze; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rwe_einsaetze (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    projekt_id uuid,
    ses_nr text,
    bestellposition text,
    werk text,
    zeitraum_von date,
    zeitraum_bis date,
    kontierung text,
    bemerkung text,
    status text DEFAULT 'offen'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    ises_status text,
    ises_netto numeric(12,2),
    rechnungs_entwurf_id uuid,
    scaffeye text,
    sachkonto text,
    geruestart text,
    lastklasse text,
    angefordert_durch text,
    angefordert_am date,
    gutschrift_nr text,
    gutschrift_datum date,
    gutschrift_netto numeric(12,2),
    gutschrift_brutto numeric(12,2),
    gutschrift_skonto_prozent numeric(5,2),
    gutschrift_skonto_bis date,
    CONSTRAINT rwe_einsaetze_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'erfasst'::text, 'abgerechnet'::text])))
);

--
-- Name: rwe_einsatz_positionen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rwe_einsatz_positionen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    einsatz_id uuid NOT NULL,
    sort integer DEFAULT 0 NOT NULL,
    leistungsnr text NOT NULL,
    leistungstext text NOT NULL,
    einheit text DEFAULT 'STD'::text NOT NULL,
    einzelpreis numeric(12,2) DEFAULT 0 NOT NULL,
    art text DEFAULT 'sonstige'::text NOT NULL,
    menge_manuell numeric(12,2),
    ises_nr text,
    CONSTRAINT rwe_einsatz_positionen_art_check CHECK ((art = ANY (ARRAY['stunden'::text, 'anfahrt'::text, 'sonstige'::text]))),
    CONSTRAINT rwe_einsatz_positionen_menge_manuell_check CHECK (((menge_manuell IS NULL) OR (menge_manuell >= (0)::numeric)))
);

--
-- Name: rwe_leistungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rwe_leistungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    leistungsnr text NOT NULL,
    leistungstext text NOT NULL,
    einheit text DEFAULT 'STD'::text NOT NULL,
    einzelpreis numeric(12,2) DEFAULT 0 NOT NULL,
    art text DEFAULT 'sonstige'::text NOT NULL,
    aktiv boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    ises_nr text,
    CONSTRAINT rwe_leistungen_art_check CHECK ((art = ANY (ARRAY['stunden'::text, 'anfahrt'::text, 'sonstige'::text]))),
    CONSTRAINT rwe_leistungen_einzelpreis_check CHECK ((einzelpreis >= (0)::numeric))
);

--
-- Name: rwe_modul; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rwe_modul (
    id boolean DEFAULT true NOT NULL,
    aktiv boolean DEFAULT false NOT NULL,
    CONSTRAINT rwe_modul_id_check CHECK (id)
);

--
-- Name: rwe_regiezettel; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rwe_regiezettel (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    einsatz_id uuid NOT NULL,
    datum date DEFAULT CURRENT_DATE NOT NULL,
    mitarbeiter text,
    stunden numeric(8,2) DEFAULT 0 NOT NULL,
    anfahrten numeric(6,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT rwe_regiezettel_anfahrten_check CHECK ((anfahrten >= (0)::numeric)),
    CONSTRAINT rwe_regiezettel_stunden_check CHECK ((stunden >= (0)::numeric))
);

--
-- Name: rwe_termin_pruefungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rwe_termin_pruefungen (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    lfd_nr integer NOT NULL,
    art text NOT NULL,
    felder text[] DEFAULT '{}'::text[] NOT NULL,
    alt jsonb,
    neu jsonb,
    markiert boolean DEFAULT false NOT NULL,
    fingerabdruck text NOT NULL,
    status text DEFAULT 'offen'::text NOT NULL,
    stand date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    entschieden_am timestamp with time zone,
    CONSTRAINT rwe_termin_pruefungen_art_check CHECK ((art = ANY (ARRAY['neu'::text, 'geaendert'::text, 'entfallen'::text]))),
    CONSTRAINT rwe_termin_pruefungen_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'uebernommen'::text, 'abgelehnt'::text])))
);

--
-- Name: rwe_termine; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rwe_termine (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    lfd_nr integer NOT NULL,
    aufbau_start date,
    aufbau_ende date,
    nutzerfreigabe date,
    tage numeric(6,2),
    kraftwerk text,
    massnahme text,
    leistungsnr text,
    bezeichnung text,
    geruest_id text,
    bemerkung text,
    status text,
    verspaetungsgrund text,
    ist_tage numeric(6,2),
    einsatz_id uuid,
    stand date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT rwe_termine_status_check CHECK (((status IS NULL) OR (status = ANY (ARRAY['puenktlich'::text, 'von_rwe_verschoben'::text, 'vom_geruestbauer_verschoben'::text]))))
);

--
-- Name: schema_migrationen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrationen (
    name text NOT NULL,
    angewendet_am timestamp with time zone DEFAULT now() NOT NULL,
    bemerkung text
);

--
-- Name: TABLE schema_migrationen; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.schema_migrationen IS 'Protokoll, welche SQL-Dateien aus supabase/ in dieser Instanz eingespielt wurden (Name ohne .sql).';

--
-- Name: site_stock; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.site_stock (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    inventory_id uuid NOT NULL,
    project_id uuid NOT NULL,
    quantity integer DEFAULT 0 NOT NULL,
    reserved_quantity integer DEFAULT 0 NOT NULL,
    min_stock integer DEFAULT 5 NOT NULL,
    status text DEFAULT 'ok'::text,
    last_counted_at timestamp with time zone,
    created_by uuid,
    updated_by uuid
);

--
-- Name: spesen_saetze; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spesen_saetze (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    regelwerk text NOT NULL,
    schluessel text NOT NULL,
    wert numeric(10,2) NOT NULL,
    gueltig_ab date NOT NULL,
    bemerkung text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT spesen_saetze_regelwerk_check CHECK ((regelwerk = ANY (ARRAY['tarif'::text, 'steuer'::text, 'betrieb'::text]))),
    CONSTRAINT spesen_saetze_wert_check CHECK ((wert >= (0)::numeric))
);

--
-- Name: spesen_tage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spesen_tage (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    work_date date NOT NULL,
    einsatzart text DEFAULT 'heimfahrt'::text NOT NULL,
    fruehstueck boolean DEFAULT false NOT NULL,
    mittag boolean DEFAULT false NOT NULL,
    abend boolean DEFAULT false NOT NULL,
    abwesenheit_stunden numeric(5,2),
    vorschlag_tarif numeric(8,2) DEFAULT 0 NOT NULL,
    vorschlag_steuer numeric(8,2) DEFAULT 0 NOT NULL,
    betrag_manuell numeric(8,2),
    begruendung text,
    notiz text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT spesen_tage_betrag_manuell_check CHECK (((betrag_manuell IS NULL) OR (betrag_manuell >= (0)::numeric))),
    CONSTRAINT spesen_tage_einsatzart_check CHECK ((einsatzart = ANY (ARRAY['heimfahrt'::text, 'auswaerts_voll'::text, 'auswaerts_anreise'::text, 'auswaerts_abreise'::text])))
);

--
-- Name: statik_dokumente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.statik_dokumente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    art text NOT NULL,
    file_name text NOT NULL,
    storage_path text NOT NULL,
    file_type text,
    groesse_bytes bigint,
    notiz text,
    hochgeladen_von uuid,
    hochgeladen_von_rolle text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT statik_dokumente_art_check CHECK ((art = ANY (ARRAY['entwurfsplan'::text, 'entwurfsstatik'::text, 'bestandsplan'::text, 'ausfuehrungsplan'::text, 'berechnung'::text, 'montageanweisung'::text, 'konformitaet'::text, 'bescheinigung'::text, 'verankerungsprotokoll'::text, 'sonstiges'::text]))),
    CONSTRAINT statik_dokumente_hochgeladen_von_rolle_check CHECK ((hochgeladen_von_rolle = ANY (ARRAY['buero'::text, 'statiker'::text])))
);

--
-- Name: statik_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.statik_status (
    project_id uuid NOT NULL,
    montagebeginn date,
    eingereicht_am date,
    freigegeben_am date,
    konformitaet_am date,
    bescheinigung_am date,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid
);

--
-- Name: steuerberater_pakete; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.steuerberater_pakete (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    monat text NOT NULL,
    empfaenger text NOT NULL,
    token_hash text NOT NULL,
    gueltig_bis timestamp with time zone NOT NULL,
    widerrufen_am timestamp with time zone,
    dateien jsonb DEFAULT '[]'::jsonb NOT NULL,
    leer jsonb DEFAULT '[]'::jsonb NOT NULL,
    mail_gesendet_am timestamp with time zone,
    erstellt_von uuid,
    erstellt_am timestamp with time zone DEFAULT now() NOT NULL,
    abgerufen_am timestamp with time zone,
    abrufe integer DEFAULT 0 NOT NULL,
    CONSTRAINT steuerberater_pakete_monat_check CHECK ((monat ~ '^\d{4}-(0[1-9]|1[0-2])$'::text))
);

--
-- Name: subcontractor_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subcontractor_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    subcontractor_id uuid NOT NULL,
    project_id uuid,
    project_name text,
    datum date NOT NULL,
    art text NOT NULL,
    menge numeric(10,2) NOT NULL,
    einheitspreis numeric(10,2) NOT NULL,
    betrag numeric(10,2) NOT NULL,
    stundenzettel boolean DEFAULT false,
    bemerkung text,
    status text DEFAULT 'offen'::text,
    created_by uuid
);

--
-- Name: subcontractors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subcontractors (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    firma text NOT NULL,
    ansprechpartner text,
    email text,
    phone text,
    street text,
    zip text,
    city text,
    ust_idnr text,
    steuernummer text,
    preis_m2_montage numeric(10,2) DEFAULT 0,
    preis_m2_demontage numeric(10,2) DEFAULT 0,
    stundensatz_regie numeric(10,2) DEFAULT 0,
    anfahrt_pauschale numeric(10,2) DEFAULT 0,
    sicherheitseinbehalt_prozent numeric(5,2) DEFAULT 0,
    gutschrift_verfahren boolean DEFAULT false,
    freistellung_bis date,
    unbedenklichkeit_bis date,
    haftpflicht_bis date,
    notizen text,
    is_active boolean DEFAULT true
);

--
-- Name: taeglicher_einsatz; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.taeglicher_einsatz (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    einsatz_datum date NOT NULL,
    project_id uuid,
    notiz text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: TABLE taeglicher_einsatz; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.taeglicher_einsatz IS 'Wochenplanung: welcher Mitarbeiter ist an welchem Tag welchem Projekt zugeordnet (Drag & Drop). Urlaub/Krankheit kommen weiterhin aus der bestehenden absences-Tabelle, nicht dupliziert.';

--
-- Name: telefon_anrufe; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.telefon_anrufe (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    extern_id text NOT NULL,
    begonnen_am timestamp with time zone DEFAULT now() NOT NULL,
    dauer_sek integer,
    nummer text,
    anrufer_name text,
    firma text,
    anliegen text DEFAULT 'sonstiges'::text NOT NULL,
    dringlichkeit text DEFAULT 'normal'::text NOT NULL,
    zusammenfassung text,
    baustelle_adresse text,
    wunschtermin text,
    status text DEFAULT 'zu_pruefen'::text NOT NULL,
    zuordnung text DEFAULT 'unbekannt'::text NOT NULL,
    customer_id uuid,
    kontakt_id uuid,
    project_id uuid,
    anfrage_id uuid,
    aufgabe_id uuid,
    notiz_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT telefon_anrufe_anliegen_check CHECK ((anliegen = ANY (ARRAY['anfrage'::text, 'rueckruf'::text, 'baustelle'::text, 'lieferant'::text, 'mitarbeiter'::text, 'sonstiges'::text]))),
    CONSTRAINT telefon_anrufe_dringlichkeit_check CHECK ((dringlichkeit = ANY (ARRAY['normal'::text, 'dringend'::text, 'notfall'::text]))),
    CONSTRAINT telefon_anrufe_status_check CHECK ((status = ANY (ARRAY['offen'::text, 'zu_pruefen'::text, 'erledigt'::text]))),
    CONSTRAINT telefon_anrufe_zuordnung_check CHECK ((zuordnung = ANY (ARRAY['kunde'::text, 'neu'::text, 'mehrere'::text, 'aehnlich'::text, 'unbekannt'::text, 'ohne_nummer'::text])))
);

--
-- Name: telefon_einstellungen; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.telefon_einstellungen (
    id boolean DEFAULT true NOT NULL,
    rueckruf_an uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT telefon_einstellungen_id_check CHECK (id)
);

--
-- Name: textbausteine; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.textbausteine (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    titel text NOT NULL,
    text text NOT NULL,
    sortierung integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);

--
-- Name: time_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.time_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    tour_id uuid,
    project_id uuid,
    work_date date NOT NULL,
    start_time timestamp with time zone,
    end_time timestamp with time zone,
    hours numeric(6,2),
    note text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    break_minutes integer DEFAULT 0 NOT NULL,
    spesen_euro numeric(8,2) DEFAULT 0,
    fahrzeit_minuten integer DEFAULT 0,
    uebernachtung boolean DEFAULT false,
    kuerzung_stunden numeric(5,2) DEFAULT 0 NOT NULL,
    kuerzung_grund text
);

--
-- Name: COLUMN time_entries.break_minutes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.time_entries.break_minutes IS 'Abgezogene Pause in Minuten (automatisch: 30 ab 6h, 45 ab 9h; oder manuell korrigiert)';

--
-- Name: COLUMN time_entries.spesen_euro; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.time_entries.spesen_euro IS 'Verpflegungsmehraufwand/Spesen in Euro, manuell erfasst (keine automatische Steuersatz-Berechnung – bewusst, da sich die gesetzlichen Pauschalen ändern können).';

--
-- Name: COLUMN time_entries.fahrzeit_minuten; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.time_entries.fahrzeit_minuten IS 'Reine Fahrzeit in Minuten, getrennt von der eigentlichen Arbeitszeit erfasst.';

--
-- Name: COLUMN time_entries.uebernachtung; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.time_entries.uebernachtung IS 'Ob an diesem Tag eine Übernachtung (auswärtige Baustelle) angefallen ist.';

--
-- Name: tour_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tour_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    tour_id uuid NOT NULL,
    employee_id uuid NOT NULL,
    role_in_tour text DEFAULT 'worker'::text,
    confirmed boolean DEFAULT false,
    confirmed_at timestamp with time zone
);

--
-- Name: tour_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tour_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    project_id uuid,
    transport_order_id uuid,
    planned_date date NOT NULL,
    start_time time without time zone,
    end_time time without time zone,
    status text DEFAULT 'planned'::text,
    vehicle_id text,
    is_optimized boolean DEFAULT false,
    optimization_notes text,
    created_by uuid,
    updated_by uuid
);

--
-- Name: tour_stops; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tour_stops (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    tour_id uuid,
    transport_order_id uuid,
    project_id uuid,
    stop_order integer NOT NULL,
    address text NOT NULL,
    lat numeric(10,8),
    lng numeric(11,8),
    estimated_arrival timestamp with time zone,
    actual_arrival timestamp with time zone,
    status text DEFAULT 'pending'::text,
    notes text
);

--
-- Name: tours; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tours (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    name text NOT NULL,
    vehicle_id uuid,
    driver_id uuid,
    status text DEFAULT 'planned'::text,
    planned_date date,
    planned_start_time time without time zone,
    estimated_duration_min integer,
    total_distance_km numeric(8,2),
    total_weight_kg integer DEFAULT 0,
    route_optimized boolean DEFAULT false,
    route_data jsonb,
    notes text,
    completed_at timestamp with time zone,
    team_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    departed_at timestamp with time zone,
    departed_lat double precision,
    departed_lng double precision,
    returned_at timestamp with time zone,
    returned_lat double precision,
    returned_lng double precision
);

--
-- Name: COLUMN tours.team_ids; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tours.team_ids IS 'Team der Tour (Mehrfachauswahl); erste ID = Fahrer (driver_id).';

--
-- Name: COLUMN tours.departed_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tours.departed_at IS 'Zeitpunkt "Vom Hof gefahren" (Knopf in Meine Touren).';

--
-- Name: COLUMN tours.returned_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tours.returned_at IS 'Zeitpunkt "Zurück auf dem Hof" (Knopf in Meine Touren).';

--
-- Name: transport_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transport_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    inventory_id uuid NOT NULL,
    from_project_id uuid,
    to_project_id uuid NOT NULL,
    quantity integer NOT NULL,
    status text DEFAULT 'pending'::text,
    priority text DEFAULT 'normal'::text,
    is_optimized boolean DEFAULT false,
    optimization_reason text,
    empty_run_saved boolean DEFAULT false,
    vehicle_id text,
    driver_id uuid,
    planned_date date,
    planned_time time without time zone,
    completed_at timestamp with time zone,
    notes text,
    created_by uuid,
    updated_by uuid
);

--
-- Name: v_bestand_abgleich; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_bestand_abgleich AS
 WITH lager AS (
         SELECT b.inventory_id,
            sum(b.menge) FILTER (WHERE ((l.typ = ANY (ARRAY['standort'::text, 'lagerbereich'::text, 'lagerplatz'::text])) AND (b.zustand = 'frei'::text))) AS neu_lager_frei
           FROM (public.bestand b
             JOIN public.lagerorte l ON ((l.id = b.lagerort_id)))
          GROUP BY b.inventory_id
        ), baustelle AS (
         SELECT site_stock.inventory_id,
            site_stock.project_id,
            (sum(site_stock.quantity))::integer AS quantity,
            (sum(site_stock.reserved_quantity))::integer AS reserved_quantity
           FROM public.site_stock
          GROUP BY site_stock.inventory_id, site_stock.project_id
        )
 SELECT 'lager'::text AS bereich,
    i.id AS inventory_id,
    i.sku,
    NULL::uuid AS project_id,
    i.quantity AS alt_menge,
    (COALESCE(lager.neu_lager_frei, (0)::bigint))::integer AS neu_menge,
    (i.quantity - (COALESCE(lager.neu_lager_frei, (0)::bigint))::integer) AS differenz
   FROM (public.inventory i
     LEFT JOIN lager ON ((lager.inventory_id = i.id)))
  WHERE (i.quantity <> COALESCE(lager.neu_lager_frei, (0)::bigint))
UNION ALL
 SELECT 'baustelle_frei'::text AS bereich,
    s.inventory_id,
    i.sku,
    s.project_id,
    s.quantity AS alt_menge,
    COALESCE(b.menge, 0) AS neu_menge,
    (s.quantity - COALESCE(b.menge, 0)) AS differenz
   FROM (((baustelle s
     JOIN public.inventory i ON ((i.id = s.inventory_id)))
     LEFT JOIN public.lagerorte l ON (((l.typ = 'baustelle'::text) AND (l.project_id = s.project_id))))
     LEFT JOIN public.bestand b ON (((b.inventory_id = s.inventory_id) AND (b.lagerort_id = l.id) AND (b.zustand = 'frei'::text))))
  WHERE (s.quantity <> COALESCE(b.menge, 0))
UNION ALL
 SELECT 'baustelle_reserviert'::text AS bereich,
    s.inventory_id,
    i.sku,
    s.project_id,
    s.reserved_quantity AS alt_menge,
    COALESCE(b.menge, 0) AS neu_menge,
    (s.reserved_quantity - COALESCE(b.menge, 0)) AS differenz
   FROM (((baustelle s
     JOIN public.inventory i ON ((i.id = s.inventory_id)))
     LEFT JOIN public.lagerorte l ON (((l.typ = 'baustelle'::text) AND (l.project_id = s.project_id))))
     LEFT JOIN public.bestand b ON (((b.inventory_id = s.inventory_id) AND (b.lagerort_id = l.id) AND (b.zustand = 'reserviert'::text))))
  WHERE (s.reserved_quantity <> COALESCE(b.menge, 0));

--
-- Name: vehicles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vehicles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    name text NOT NULL,
    license_plate text NOT NULL,
    type text DEFAULT 'transporter'::text,
    capacity_kg integer DEFAULT 1000,
    volume_m3 numeric(5,2) DEFAULT 15.0,
    fuel_type text DEFAULT 'diesel'::text,
    status text DEFAULT 'available'::text,
    current_location text,
    last_gps_lat numeric(10,8),
    last_gps_lng numeric(11,8),
    last_gps_at timestamp with time zone,
    notes text,
    is_active boolean DEFAULT true,
    typ text,
    zulaessiges_gesamtgewicht_kg numeric(10,2),
    nutzlast_kg numeric(10,2),
    hoehe_m numeric(4,2),
    breite_m numeric(4,2),
    laenge_m numeric(5,2),
    achslast_kg integer,
    achsen integer,
    schadstoffklasse text,
    maut_pro_km_cent numeric(6,2),
    hat_kran boolean DEFAULT false NOT NULL,
    anhaenger_kupplung boolean DEFAULT false NOT NULL
);

--
-- Name: COLUMN vehicles.zulaessiges_gesamtgewicht_kg; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.vehicles.zulaessiges_gesamtgewicht_kg IS 'Zulässiges Gesamtgewicht in kg - bestimmt die erforderliche Führerschein-Klasse';

--
-- Name: COLUMN vehicles.nutzlast_kg; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.vehicles.nutzlast_kg IS 'Nutzlast in kg - für automatische Fahrzeug-Vorauswahl anhand Materialgewicht';

--
-- Name: vermittler; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vermittler (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    art text DEFAULT 'architekt'::text NOT NULL,
    name text NOT NULL,
    ansprechpartner text,
    email text,
    phone text,
    street text,
    zip text,
    city text,
    notiz text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vermittler_art_check CHECK ((art = ANY (ARRAY['architekt'::text, 'behoerde'::text, 'planer'::text, 'generalunternehmer'::text, 'sonstige'::text])))
);

--
-- Name: zahlungswarnung_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zahlungswarnung_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    stufe text NOT NULL,
    gesendet_am timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT zahlungswarnung_log_stufe_check CHECK ((stufe = ANY (ARRAY['bald'::text, 'ueberfaellig'::text, 'ueberfaellig_14'::text])))
);

--
-- Name: zeit_abschnitte; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zeit_abschnitte (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    work_date date NOT NULL,
    art text NOT NULL,
    start_time timestamp with time zone NOT NULL,
    end_time timestamp with time zone NOT NULL,
    project_id uuid,
    note text,
    quelle text DEFAULT 'manuell'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT zeit_abschnitte_art_check CHECK ((art = ANY (ARRAY['baustelle'::text, 'fahrt_hof'::text, 'fahrt_zum_hof'::text, 'pause'::text, 'schlechtwetter'::text, 'fortbildung'::text, 'weiterfahrt'::text, 'arbeitszeit'::text, 'arbeitszeit_lager'::text]))),
    CONSTRAINT zeit_abschnitte_check CHECK ((end_time > start_time)),
    CONSTRAINT zeit_abschnitte_quelle_check CHECK ((quelle = ANY (ARRAY['manuell'::text, 'ortung'::text, 'knopf'::text, 'mitarbeiter'::text])))
);

--
-- Name: zeit_lauf; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zeit_lauf (
    employee_id uuid NOT NULL,
    art text NOT NULL,
    start_time timestamp with time zone NOT NULL,
    project_id uuid,
    davor_art text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT zeit_lauf_art_check CHECK ((art = ANY (ARRAY['baustelle'::text, 'fahrt_hof'::text, 'fahrt_zum_hof'::text, 'pause'::text, 'schlechtwetter'::text, 'fortbildung'::text, 'weiterfahrt'::text, 'arbeitszeit'::text, 'arbeitszeit_lager'::text]))),
    CONSTRAINT zeit_lauf_davor_art_check CHECK (((davor_art IS NULL) OR (davor_art = ANY (ARRAY['baustelle'::text, 'fahrt_hof'::text, 'fahrt_zum_hof'::text, 'weiterfahrt'::text, 'arbeitszeit'::text, 'arbeitszeit_lager'::text]))))
);

--
-- Name: aenderungsprotokoll id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aenderungsprotokoll ALTER COLUMN id SET DEFAULT nextval('public.aenderungsprotokoll_id_seq'::regclass);

--
-- Name: anmeldeprotokoll id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anmeldeprotokoll ALTER COLUMN id SET DEFAULT nextval('public.anmeldeprotokoll_id_seq'::regclass);

--
-- Name: faktura_migration_protokoll id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.faktura_migration_protokoll ALTER COLUMN id SET DEFAULT nextval('public.faktura_migration_protokoll_id_seq'::regclass);

--
-- Name: abrechnung_historie abrechnung_historie_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abrechnung_historie
    ADD CONSTRAINT abrechnung_historie_pkey PRIMARY KEY (id);

--
-- Name: abrechnung_m2 abrechnung_m2_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abrechnung_m2
    ADD CONSTRAINT abrechnung_m2_pkey PRIMARY KEY (id);

--
-- Name: abrechnungsposten abrechnungsposten_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abrechnungsposten
    ADD CONSTRAINT abrechnungsposten_pkey PRIMARY KEY (id);

--
-- Name: absences absences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_pkey PRIMARY KEY (id);

--
-- Name: aenderungsprotokoll aenderungsprotokoll_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aenderungsprotokoll
    ADD CONSTRAINT aenderungsprotokoll_pkey PRIMARY KEY (id);

--
-- Name: anfrage_zugaenge anfrage_zugaenge_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anfrage_zugaenge
    ADD CONSTRAINT anfrage_zugaenge_pkey PRIMARY KEY (id);

--
-- Name: anfrage_zugaenge anfrage_zugaenge_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anfrage_zugaenge
    ADD CONSTRAINT anfrage_zugaenge_token_key UNIQUE (token);

--
-- Name: anmeldeprotokoll anmeldeprotokoll_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anmeldeprotokoll
    ADD CONSTRAINT anmeldeprotokoll_pkey PRIMARY KEY (id);

--
-- Name: aufgaben aufgaben_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aufgaben
    ADD CONSTRAINT aufgaben_pkey PRIMARY KEY (id);

--
-- Name: ausschreibung_dateien ausschreibung_dateien_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ausschreibung_dateien
    ADD CONSTRAINT ausschreibung_dateien_pkey PRIMARY KEY (id);

--
-- Name: ausschreibungen ausschreibungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ausschreibungen
    ADD CONSTRAINT ausschreibungen_pkey PRIMARY KEY (id);

--
-- Name: bestand bestand_inventory_id_lagerort_id_zustand_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bestand
    ADD CONSTRAINT bestand_inventory_id_lagerort_id_zustand_key UNIQUE (inventory_id, lagerort_id, zustand);

--
-- Name: bestand bestand_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bestand
    ADD CONSTRAINT bestand_pkey PRIMARY KEY (id);

--
-- Name: besuche besuche_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.besuche
    ADD CONSTRAINT besuche_pkey PRIMARY KEY (id);

--
-- Name: betriebsferien betriebsferien_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.betriebsferien
    ADD CONSTRAINT betriebsferien_pkey PRIMARY KEY (id);

--
-- Name: betriebskalender betriebskalender_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.betriebskalender
    ADD CONSTRAINT betriebskalender_pkey PRIMARY KEY (id);

--
-- Name: bewegungsarten bewegungsarten_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bewegungsarten
    ADD CONSTRAINT bewegungsarten_pkey PRIMARY KEY (code);

--
-- Name: buchhaltung_buchungen buchhaltung_buchungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.buchhaltung_buchungen
    ADD CONSTRAINT buchhaltung_buchungen_pkey PRIMARY KEY (id);

--
-- Name: buchhaltung_konten buchhaltung_konten_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.buchhaltung_konten
    ADD CONSTRAINT buchhaltung_konten_pkey PRIMARY KEY (nummer);

--
-- Name: cad_projekt_staende cad_projekt_staende_cad_projekt_id_revision_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projekt_staende
    ADD CONSTRAINT cad_projekt_staende_cad_projekt_id_revision_key UNIQUE (cad_projekt_id, revision);

--
-- Name: cad_projekt_staende cad_projekt_staende_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projekt_staende
    ADD CONSTRAINT cad_projekt_staende_pkey PRIMARY KEY (id);

--
-- Name: cad_projekt_verknuepfung_log cad_projekt_verknuepfung_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projekt_verknuepfung_log
    ADD CONSTRAINT cad_projekt_verknuepfung_log_pkey PRIMARY KEY (id);

--
-- Name: cad_projekte cad_projekte_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projekte
    ADD CONSTRAINT cad_projekte_pkey PRIMARY KEY (id);

--
-- Name: cad_projektnummer_log cad_projektnummer_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projektnummer_log
    ADD CONSTRAINT cad_projektnummer_log_pkey PRIMARY KEY (id);

--
-- Name: cad_projektnummer_verwendung cad_projektnummer_verwendung_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projektnummer_verwendung
    ADD CONSTRAINT cad_projektnummer_verwendung_pkey PRIMARY KEY (id);

--
-- Name: cockpit_zugriff cockpit_zugriff_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cockpit_zugriff
    ADD CONSTRAINT cockpit_zugriff_pkey PRIMARY KEY (user_id);

--
-- Name: company_settings company_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_settings
    ADD CONSTRAINT company_settings_pkey PRIMARY KEY (id);

--
-- Name: customer_contacts customer_contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_contacts
    ADD CONSTRAINT customer_contacts_pkey PRIMARY KEY (id);

--
-- Name: customer_emails customer_emails_customer_id_email_account_id_imap_mailbox_i_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_emails
    ADD CONSTRAINT customer_emails_customer_id_email_account_id_imap_mailbox_i_key UNIQUE (customer_id, email_account_id, imap_mailbox, imap_uid);

--
-- Name: customer_emails customer_emails_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_emails
    ADD CONSTRAINT customer_emails_pkey PRIMARY KEY (id);

--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);

--
-- Name: datenblaetter datenblaetter_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.datenblaetter
    ADD CONSTRAINT datenblaetter_pkey PRIMARY KEY (id);

--
-- Name: datenblaetter datenblaetter_storage_path_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.datenblaetter
    ADD CONSTRAINT datenblaetter_storage_path_key UNIQUE (storage_path);

--
-- Name: delivery_note_counters delivery_note_counters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_note_counters
    ADD CONSTRAINT delivery_note_counters_pkey PRIMARY KEY (year);

--
-- Name: delivery_notes delivery_notes_ls_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_ls_number_key UNIQUE (ls_number);

--
-- Name: delivery_notes delivery_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_pkey PRIMARY KEY (id);

--
-- Name: demo_ip_sperre demo_ip_sperre_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demo_ip_sperre
    ADD CONSTRAINT demo_ip_sperre_pkey PRIMARY KEY (ip);

--
-- Name: dispo_aenderungen dispo_aenderungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_aenderungen
    ADD CONSTRAINT dispo_aenderungen_pkey PRIMARY KEY (id);

--
-- Name: dispo_aufgaben dispo_aufgaben_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_aufgaben
    ADD CONSTRAINT dispo_aufgaben_pkey PRIMARY KEY (id);

--
-- Name: dispo_ausnahmen dispo_ausnahmen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_ausnahmen
    ADD CONSTRAINT dispo_ausnahmen_pkey PRIMARY KEY (id);

--
-- Name: dispo_einsaetze dispo_einsaetze_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_einsaetze
    ADD CONSTRAINT dispo_einsaetze_pkey PRIMARY KEY (id);

--
-- Name: dispo_einsatz_ressourcen dispo_einsatz_ressourcen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_einsatz_ressourcen
    ADD CONSTRAINT dispo_einsatz_ressourcen_pkey PRIMARY KEY (id);

--
-- Name: dispo_materialbewegungen dispo_materialbewegungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_materialbewegungen
    ADD CONSTRAINT dispo_materialbewegungen_pkey PRIMARY KEY (id);

--
-- Name: dispo_sperren dispo_sperren_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_sperren
    ADD CONSTRAINT dispo_sperren_pkey PRIMARY KEY (id);

--
-- Name: dokument_vorlagen dokument_vorlagen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dokument_vorlagen
    ADD CONSTRAINT dokument_vorlagen_pkey PRIMARY KEY (art);

--
-- Name: drivers drivers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_pkey PRIMARY KEY (id);

--
-- Name: eingangsrechnungen eingangsrechnungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eingangsrechnungen
    ADD CONSTRAINT eingangsrechnungen_pkey PRIMARY KEY (id);

--
-- Name: email_accounts email_accounts_employee_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_accounts
    ADD CONSTRAINT email_accounts_employee_id_key UNIQUE (employee_id);

--
-- Name: email_accounts email_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_accounts
    ADD CONSTRAINT email_accounts_pkey PRIMARY KEY (id);

--
-- Name: email_log email_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_log
    ADD CONSTRAINT email_log_pkey PRIMARY KEY (id);

--
-- Name: employee_akte_info employee_akte_info_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_akte_info
    ADD CONSTRAINT employee_akte_info_pkey PRIMARY KEY (employee_id);

--
-- Name: employee_darlehen_ereignisse employee_darlehen_ereignisse_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_darlehen_ereignisse
    ADD CONSTRAINT employee_darlehen_ereignisse_pkey PRIMARY KEY (id);

--
-- Name: employee_darlehen employee_darlehen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_darlehen
    ADD CONSTRAINT employee_darlehen_pkey PRIMARY KEY (id);

--
-- Name: employee_documents employee_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_documents
    ADD CONSTRAINT employee_documents_pkey PRIMARY KEY (id);

--
-- Name: employee_erstellte_dokumente employee_erstellte_dokumente_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_erstellte_dokumente
    ADD CONSTRAINT employee_erstellte_dokumente_pkey PRIMARY KEY (id);

--
-- Name: employee_fahrtgeld employee_fahrtgeld_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_fahrtgeld
    ADD CONSTRAINT employee_fahrtgeld_pkey PRIMARY KEY (employee_id);

--
-- Name: employee_konditionen employee_konditionen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_konditionen
    ADD CONSTRAINT employee_konditionen_pkey PRIMARY KEY (employee_id);

--
-- Name: employee_notes employee_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_notes
    ADD CONSTRAINT employee_notes_pkey PRIMARY KEY (id);

--
-- Name: employee_personal employee_personal_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_personal
    ADD CONSTRAINT employee_personal_pkey PRIMARY KEY (employee_id);

--
-- Name: employee_pfaendungen employee_pfaendungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_pfaendungen
    ADD CONSTRAINT employee_pfaendungen_pkey PRIMARY KEY (id);

--
-- Name: employee_sachbezuege employee_sachbezuege_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_sachbezuege
    ADD CONSTRAINT employee_sachbezuege_pkey PRIMARY KEY (id);

--
-- Name: employee_skills employee_skills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_skills
    ADD CONSTRAINT employee_skills_pkey PRIMARY KEY (id);

--
-- Name: employee_sonderzahlungen employee_sonderzahlungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_sonderzahlungen
    ADD CONSTRAINT employee_sonderzahlungen_pkey PRIMARY KEY (id);

--
-- Name: employee_urlaubsanspruch employee_urlaubsanspruch_employee_id_gueltig_ab_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_urlaubsanspruch
    ADD CONSTRAINT employee_urlaubsanspruch_employee_id_gueltig_ab_key UNIQUE (employee_id, gueltig_ab);

--
-- Name: employee_urlaubsanspruch employee_urlaubsanspruch_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_urlaubsanspruch
    ADD CONSTRAINT employee_urlaubsanspruch_pkey PRIMARY KEY (id);

--
-- Name: employee_urlaubsuebertrag employee_urlaubsuebertrag_employee_id_jahr_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_urlaubsuebertrag
    ADD CONSTRAINT employee_urlaubsuebertrag_employee_id_jahr_key UNIQUE (employee_id, jahr);

--
-- Name: employee_urlaubsuebertrag employee_urlaubsuebertrag_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_urlaubsuebertrag
    ADD CONSTRAINT employee_urlaubsuebertrag_pkey PRIMARY KEY (id);

--
-- Name: employee_wages employee_wages_employee_id_gueltig_ab_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_wages
    ADD CONSTRAINT employee_wages_employee_id_gueltig_ab_key UNIQUE (employee_id, gueltig_ab);

--
-- Name: employee_wages employee_wages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_wages
    ADD CONSTRAINT employee_wages_pkey PRIMARY KEY (id);

--
-- Name: employees employees_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_email_key UNIQUE (email);

--
-- Name: employees employees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);

--
-- Name: externe_anfragen_dateien externe_anfragen_dateien_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.externe_anfragen_dateien
    ADD CONSTRAINT externe_anfragen_dateien_pkey PRIMARY KEY (id);

--
-- Name: externe_anfragen externe_anfragen_nummer_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.externe_anfragen
    ADD CONSTRAINT externe_anfragen_nummer_key UNIQUE (nummer);

--
-- Name: externe_anfragen externe_anfragen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.externe_anfragen
    ADD CONSTRAINT externe_anfragen_pkey PRIMARY KEY (id);

--
-- Name: externe_anfragen_protokoll externe_anfragen_protokoll_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.externe_anfragen_protokoll
    ADD CONSTRAINT externe_anfragen_protokoll_pkey PRIMARY KEY (id);

--
-- Name: fahrzeug_dokumente fahrzeug_dokumente_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fahrzeug_dokumente
    ADD CONSTRAINT fahrzeug_dokumente_pkey PRIMARY KEY (id);

--
-- Name: fahrzeug_fristen fahrzeug_fristen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fahrzeug_fristen
    ADD CONSTRAINT fahrzeug_fristen_pkey PRIMARY KEY (id);

--
-- Name: fahrzeuge fahrzeuge_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fahrzeuge
    ADD CONSTRAINT fahrzeuge_pkey PRIMARY KEY (id);

--
-- Name: faktura_idempotenz faktura_idempotenz_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.faktura_idempotenz
    ADD CONSTRAINT faktura_idempotenz_pkey PRIMARY KEY (schluessel);

--
-- Name: faktura_migration_protokoll faktura_migration_protokoll_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.faktura_migration_protokoll
    ADD CONSTRAINT faktura_migration_protokoll_pkey PRIMARY KEY (id);

--
-- Name: firmen_dokumente firmen_dokumente_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmen_dokumente
    ADD CONSTRAINT firmen_dokumente_pkey PRIMARY KEY (id);

--
-- Name: freie_angebote freie_angebote_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.freie_angebote
    ADD CONSTRAINT freie_angebote_pkey PRIMARY KEY (id);

--
-- Name: fremd_angebote fremd_angebote_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fremd_angebote
    ADD CONSTRAINT fremd_angebote_pkey PRIMARY KEY (id);

--
-- Name: geruest_abschnitt_ereignisse geruest_abschnitt_ereignisse_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geruest_abschnitt_ereignisse
    ADD CONSTRAINT geruest_abschnitt_ereignisse_pkey PRIMARY KEY (id);

--
-- Name: geruest_abschnitte geruest_abschnitte_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geruest_abschnitte
    ADD CONSTRAINT geruest_abschnitte_pkey PRIMARY KEY (id);

--
-- Name: geruestsysteme geruestsysteme_hersteller_id_schluessel_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geruestsysteme
    ADD CONSTRAINT geruestsysteme_hersteller_id_schluessel_key UNIQUE (hersteller_id, schluessel);

--
-- Name: geruestsysteme geruestsysteme_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geruestsysteme
    ADD CONSTRAINT geruestsysteme_pkey PRIMARY KEY (id);

--
-- Name: gewicht_messungen gewicht_messungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gewicht_messungen
    ADD CONSTRAINT gewicht_messungen_pkey PRIMARY KEY (id);

--
-- Name: gps_tracking gps_tracking_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gps_tracking
    ADD CONSTRAINT gps_tracking_pkey PRIMARY KEY (id);

--
-- Name: hersteller hersteller_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hersteller
    ADD CONSTRAINT hersteller_pkey PRIMARY KEY (id);

--
-- Name: hersteller hersteller_schluessel_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hersteller
    ADD CONSTRAINT hersteller_schluessel_key UNIQUE (schluessel);

--
-- Name: impact_events impact_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.impact_events
    ADD CONSTRAINT impact_events_pkey PRIMARY KEY (id);

--
-- Name: import_laeufe import_laeufe_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_laeufe
    ADD CONSTRAINT import_laeufe_pkey PRIMARY KEY (id);

--
-- Name: import_protokolle import_protokolle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_protokolle
    ADD CONSTRAINT import_protokolle_pkey PRIMARY KEY (id);

--
-- Name: import_zeilen import_zeilen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_zeilen
    ADD CONSTRAINT import_zeilen_pkey PRIMARY KEY (id);

--
-- Name: inventory inventory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_pkey PRIMARY KEY (id);

--
-- Name: inventory inventory_sku_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_sku_key UNIQUE (sku);

--
-- Name: inventory_transactions inventory_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_transactions
    ADD CONSTRAINT inventory_transactions_pkey PRIMARY KEY (id);

--
-- Name: invoice_archive invoice_archive_invoice_id_format_sha256_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_archive
    ADD CONSTRAINT invoice_archive_invoice_id_format_sha256_key UNIQUE (invoice_id, format, sha256);

--
-- Name: invoice_archive invoice_archive_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_archive
    ADD CONSTRAINT invoice_archive_pkey PRIMARY KEY (id);

--
-- Name: invoice_attachments invoice_attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_attachments
    ADD CONSTRAINT invoice_attachments_pkey PRIMARY KEY (id);

--
-- Name: invoice_counters invoice_counters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_counters
    ADD CONSTRAINT invoice_counters_pkey PRIMARY KEY (year, prefix);

--
-- Name: invoice_dispatches invoice_dispatches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_dispatches
    ADD CONSTRAINT invoice_dispatches_pkey PRIMARY KEY (id);

--
-- Name: invoice_drafts invoice_drafts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_drafts
    ADD CONSTRAINT invoice_drafts_pkey PRIMARY KEY (id);

--
-- Name: invoice_freigabe_override invoice_freigabe_override_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_freigabe_override
    ADD CONSTRAINT invoice_freigabe_override_pkey PRIMARY KEY (id);

--
-- Name: invoice_payments invoice_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_payments
    ADD CONSTRAINT invoice_payments_pkey PRIMARY KEY (id);

--
-- Name: invoice_pruef_links invoice_pruef_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_pruef_links
    ADD CONSTRAINT invoice_pruef_links_pkey PRIMARY KEY (id);

--
-- Name: invoice_pruef_links invoice_pruef_links_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_pruef_links
    ADD CONSTRAINT invoice_pruef_links_token_key UNIQUE (token);

--
-- Name: invoice_pruefungen invoice_pruefungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_pruefungen
    ADD CONSTRAINT invoice_pruefungen_pkey PRIMARY KEY (id);

--
-- Name: invoices invoices_invoice_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_invoice_number_key UNIQUE (invoice_number);

--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);

--
-- Name: kalender_teilnehmer kalender_teilnehmer_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kalender_teilnehmer
    ADD CONSTRAINT kalender_teilnehmer_pkey PRIMARY KEY (termin_id, user_id);

--
-- Name: kalender_termine kalender_termine_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kalender_termine
    ADD CONSTRAINT kalender_termine_pkey PRIMARY KEY (id);

--
-- Name: katalog_artikel_historie katalog_artikel_historie_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_artikel_historie
    ADD CONSTRAINT katalog_artikel_historie_pkey PRIMARY KEY (id);

--
-- Name: katalog_artikel katalog_artikel_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_artikel
    ADD CONSTRAINT katalog_artikel_pkey PRIMARY KEY (id);

--
-- Name: katalog_dokumente katalog_dokumente_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_dokumente
    ADD CONSTRAINT katalog_dokumente_pkey PRIMARY KEY (id);

--
-- Name: katalog_dokumente katalog_dokumente_sha256_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_dokumente
    ADD CONSTRAINT katalog_dokumente_sha256_key UNIQUE (sha256);

--
-- Name: ki_jobs ki_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ki_jobs
    ADD CONSTRAINT ki_jobs_pkey PRIMARY KEY (id);

--
-- Name: kolonnen kolonnen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kolonnen
    ADD CONSTRAINT kolonnen_pkey PRIMARY KEY (id);

--
-- Name: kunden_notizen kunden_notizen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kunden_notizen
    ADD CONSTRAINT kunden_notizen_pkey PRIMARY KEY (id);

--
-- Name: kunden_unterlagen kunden_unterlagen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kunden_unterlagen
    ADD CONSTRAINT kunden_unterlagen_pkey PRIMARY KEY (id);

--
-- Name: kunden_unterlagen kunden_unterlagen_storage_path_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kunden_unterlagen
    ADD CONSTRAINT kunden_unterlagen_storage_path_key UNIQUE (storage_path);

--
-- Name: lagerorte lagerorte_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lagerorte
    ADD CONSTRAINT lagerorte_pkey PRIMARY KEY (id);

--
-- Name: lagerorte lagerorte_schluessel_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lagerorte
    ADD CONSTRAINT lagerorte_schluessel_key UNIQUE (schluessel);

--
-- Name: lead_termine lead_termine_datum_uhrzeit_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lead_termine
    ADD CONSTRAINT lead_termine_datum_uhrzeit_key UNIQUE (datum, uhrzeit);

--
-- Name: lead_termine lead_termine_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lead_termine
    ADD CONSTRAINT lead_termine_pkey PRIMARY KEY (id);

--
-- Name: leistungskatalog leistungskatalog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leistungskatalog
    ADD CONSTRAINT leistungskatalog_pkey PRIMARY KEY (id);

--
-- Name: lieferanten_bestellungen lieferanten_bestellungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lieferanten_bestellungen
    ADD CONSTRAINT lieferanten_bestellungen_pkey PRIMARY KEY (id);

--
-- Name: lieferanten_bestellungen lieferanten_bestellungen_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lieferanten_bestellungen
    ADD CONSTRAINT lieferanten_bestellungen_token_key UNIQUE (token);

--
-- Name: lohn_saetze lohn_saetze_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lohn_saetze
    ADD CONSTRAINT lohn_saetze_pkey PRIMARY KEY (schluessel, gueltig_ab);

--
-- Name: material_abschnitte material_abschnitte_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_abschnitte
    ADD CONSTRAINT material_abschnitte_pkey PRIMARY KEY (project_id);

--
-- Name: material_kategorien material_kategorien_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_kategorien
    ADD CONSTRAINT material_kategorien_pkey PRIMARY KEY (id);

--
-- Name: material_kategorien material_kategorien_schluessel_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_kategorien
    ADD CONSTRAINT material_kategorien_schluessel_key UNIQUE (schluessel);

--
-- Name: material_rental_abrechnungen material_rental_abrechnungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_rental_abrechnungen
    ADD CONSTRAINT material_rental_abrechnungen_pkey PRIMARY KEY (id);

--
-- Name: material_rentals material_rentals_nummer_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_rentals
    ADD CONSTRAINT material_rentals_nummer_key UNIQUE (nummer);

--
-- Name: material_rentals material_rentals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_rentals
    ADD CONSTRAINT material_rentals_pkey PRIMARY KEY (id);

--
-- Name: material_sales material_sales_nummer_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_sales
    ADD CONSTRAINT material_sales_nummer_key UNIQUE (nummer);

--
-- Name: material_sales material_sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_sales
    ADD CONSTRAINT material_sales_pkey PRIMARY KEY (id);

--
-- Name: materialbeleg_positionen materialbeleg_positionen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbeleg_positionen
    ADD CONSTRAINT materialbeleg_positionen_pkey PRIMARY KEY (id);

--
-- Name: materialbelege materialbelege_belegnummer_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbelege
    ADD CONSTRAINT materialbelege_belegnummer_key UNIQUE (belegnummer);

--
-- Name: materialbelege materialbelege_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbelege
    ADD CONSTRAINT materialbelege_pkey PRIMARY KEY (id);

--
-- Name: miet_preisliste miet_preisliste_art_gruppe_bezeichnung_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.miet_preisliste
    ADD CONSTRAINT miet_preisliste_art_gruppe_bezeichnung_key UNIQUE (art, gruppe, bezeichnung);

--
-- Name: miet_preisliste miet_preisliste_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.miet_preisliste
    ADD CONSTRAINT miet_preisliste_pkey PRIMARY KEY (id);

--
-- Name: number_series number_series_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.number_series
    ADD CONSTRAINT number_series_pkey PRIMARY KEY (category);

--
-- Name: nwd_jobs nwd_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nwd_jobs
    ADD CONSTRAINT nwd_jobs_pkey PRIMARY KEY (id);

--
-- Name: payroll_documents payroll_documents_employee_id_month_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_documents
    ADD CONSTRAINT payroll_documents_employee_id_month_key UNIQUE (employee_id, month);

--
-- Name: payroll_documents payroll_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_documents
    ADD CONSTRAINT payroll_documents_pkey PRIMARY KEY (id);

--
-- Name: personal_erinnerungen personal_erinnerungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_erinnerungen
    ADD CONSTRAINT personal_erinnerungen_pkey PRIMARY KEY (schluessel, gueltig_bis);

--
-- Name: personalfragebogen personalfragebogen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personalfragebogen
    ADD CONSTRAINT personalfragebogen_pkey PRIMARY KEY (employee_id);

--
-- Name: pfaendung_grenzen pfaendung_grenzen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pfaendung_grenzen
    ADD CONSTRAINT pfaendung_grenzen_pkey PRIMARY KEY (gueltig_ab);

--
-- Name: pfaendung_monate pfaendung_monate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pfaendung_monate
    ADD CONSTRAINT pfaendung_monate_pkey PRIMARY KEY (employee_id, monat);

--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

--
-- Name: project_access_tokens project_access_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_access_tokens
    ADD CONSTRAINT project_access_tokens_pkey PRIMARY KEY (id);

--
-- Name: project_access_tokens project_access_tokens_project_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_access_tokens
    ADD CONSTRAINT project_access_tokens_project_id_key UNIQUE (project_id);

--
-- Name: project_access_tokens project_access_tokens_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_access_tokens
    ADD CONSTRAINT project_access_tokens_token_key UNIQUE (token);

--
-- Name: project_assignments project_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_assignments
    ADD CONSTRAINT project_assignments_pkey PRIMARY KEY (id);

--
-- Name: project_assignments project_assignments_project_id_employee_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_assignments
    ADD CONSTRAINT project_assignments_project_id_employee_id_key UNIQUE (project_id, employee_id);

--
-- Name: project_events project_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_events
    ADD CONSTRAINT project_events_pkey PRIMARY KEY (id);

--
-- Name: project_freimeldungen project_freimeldungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_freimeldungen
    ADD CONSTRAINT project_freimeldungen_pkey PRIMARY KEY (id);

--
-- Name: project_genehmigungen project_genehmigungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_genehmigungen
    ADD CONSTRAINT project_genehmigungen_pkey PRIMARY KEY (id);

--
-- Name: project_mappe_links project_mappe_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_mappe_links
    ADD CONSTRAINT project_mappe_links_pkey PRIMARY KEY (id);

--
-- Name: project_mappe_links project_mappe_links_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_mappe_links
    ADD CONSTRAINT project_mappe_links_token_key UNIQUE (token);

--
-- Name: project_mappe_reiter project_mappe_reiter_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_mappe_reiter
    ADD CONSTRAINT project_mappe_reiter_pkey PRIMARY KEY (id);

--
-- Name: project_media project_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_media
    ADD CONSTRAINT project_media_pkey PRIMARY KEY (id);

--
-- Name: project_meldungen project_meldungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_meldungen
    ADD CONSTRAINT project_meldungen_pkey PRIMARY KEY (id);

--
-- Name: project_stand_links project_stand_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_stand_links
    ADD CONSTRAINT project_stand_links_pkey PRIMARY KEY (id);

--
-- Name: project_stand_links project_stand_links_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_stand_links
    ADD CONSTRAINT project_stand_links_token_key UNIQUE (token);

--
-- Name: project_statiker project_statiker_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_statiker
    ADD CONSTRAINT project_statiker_pkey PRIMARY KEY (project_id, user_id);

--
-- Name: project_versions project_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_versions
    ADD CONSTRAINT project_versions_pkey PRIMARY KEY (id);

--
-- Name: project_view_links project_view_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_view_links
    ADD CONSTRAINT project_view_links_pkey PRIMARY KEY (id);

--
-- Name: project_view_links project_view_links_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_view_links
    ADD CONSTRAINT project_view_links_token_key UNIQUE (token);

--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);

--
-- Name: projekt_lv projekt_lv_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projekt_lv
    ADD CONSTRAINT projekt_lv_pkey PRIMARY KEY (id);

--
-- Name: projekt_lv projekt_lv_project_id_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projekt_lv
    ADD CONSTRAINT projekt_lv_project_id_version_key UNIQUE (project_id, version);

--
-- Name: projekt_vermittler projekt_vermittler_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projekt_vermittler
    ADD CONSTRAINT projekt_vermittler_pkey PRIMARY KEY (project_id);

--
-- Name: regieberichte regieberichte_nummer_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regieberichte
    ADD CONSTRAINT regieberichte_nummer_key UNIQUE (nummer);

--
-- Name: regieberichte regieberichte_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regieberichte
    ADD CONSTRAINT regieberichte_pkey PRIMARY KEY (id);

--
-- Name: rwe_einsaetze rwe_einsaetze_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_einsaetze
    ADD CONSTRAINT rwe_einsaetze_pkey PRIMARY KEY (id);

--
-- Name: rwe_einsatz_positionen rwe_einsatz_positionen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_einsatz_positionen
    ADD CONSTRAINT rwe_einsatz_positionen_pkey PRIMARY KEY (id);

--
-- Name: rwe_leistungen rwe_leistungen_leistungsnr_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_leistungen
    ADD CONSTRAINT rwe_leistungen_leistungsnr_key UNIQUE (leistungsnr);

--
-- Name: rwe_leistungen rwe_leistungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_leistungen
    ADD CONSTRAINT rwe_leistungen_pkey PRIMARY KEY (id);

--
-- Name: rwe_modul rwe_modul_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_modul
    ADD CONSTRAINT rwe_modul_pkey PRIMARY KEY (id);

--
-- Name: rwe_regiezettel rwe_regiezettel_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_regiezettel
    ADD CONSTRAINT rwe_regiezettel_pkey PRIMARY KEY (id);

--
-- Name: rwe_termin_pruefungen rwe_termin_pruefungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_termin_pruefungen
    ADD CONSTRAINT rwe_termin_pruefungen_pkey PRIMARY KEY (id);

--
-- Name: rwe_termine rwe_termine_lfd_nr_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_termine
    ADD CONSTRAINT rwe_termine_lfd_nr_key UNIQUE (lfd_nr);

--
-- Name: rwe_termine rwe_termine_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_termine
    ADD CONSTRAINT rwe_termine_pkey PRIMARY KEY (id);

--
-- Name: schema_migrationen schema_migrationen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrationen
    ADD CONSTRAINT schema_migrationen_pkey PRIMARY KEY (name);

--
-- Name: site_stock site_stock_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_stock
    ADD CONSTRAINT site_stock_pkey PRIMARY KEY (id);

--
-- Name: spesen_saetze spesen_saetze_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spesen_saetze
    ADD CONSTRAINT spesen_saetze_pkey PRIMARY KEY (id);

--
-- Name: spesen_saetze spesen_saetze_regelwerk_schluessel_gueltig_ab_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spesen_saetze
    ADD CONSTRAINT spesen_saetze_regelwerk_schluessel_gueltig_ab_key UNIQUE (regelwerk, schluessel, gueltig_ab);

--
-- Name: spesen_tage spesen_tage_employee_id_work_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spesen_tage
    ADD CONSTRAINT spesen_tage_employee_id_work_date_key UNIQUE (employee_id, work_date);

--
-- Name: spesen_tage spesen_tage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spesen_tage
    ADD CONSTRAINT spesen_tage_pkey PRIMARY KEY (id);

--
-- Name: statik_dokumente statik_dokumente_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statik_dokumente
    ADD CONSTRAINT statik_dokumente_pkey PRIMARY KEY (id);

--
-- Name: statik_status statik_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statik_status
    ADD CONSTRAINT statik_status_pkey PRIMARY KEY (project_id);

--
-- Name: steuerberater_pakete steuerberater_pakete_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.steuerberater_pakete
    ADD CONSTRAINT steuerberater_pakete_pkey PRIMARY KEY (id);

--
-- Name: steuerberater_pakete steuerberater_pakete_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.steuerberater_pakete
    ADD CONSTRAINT steuerberater_pakete_token_hash_key UNIQUE (token_hash);

--
-- Name: subcontractor_entries subcontractor_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcontractor_entries
    ADD CONSTRAINT subcontractor_entries_pkey PRIMARY KEY (id);

--
-- Name: subcontractors subcontractors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcontractors
    ADD CONSTRAINT subcontractors_pkey PRIMARY KEY (id);

--
-- Name: taeglicher_einsatz taeglicher_einsatz_employee_id_einsatz_datum_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taeglicher_einsatz
    ADD CONSTRAINT taeglicher_einsatz_employee_id_einsatz_datum_key UNIQUE (employee_id, einsatz_datum);

--
-- Name: taeglicher_einsatz taeglicher_einsatz_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taeglicher_einsatz
    ADD CONSTRAINT taeglicher_einsatz_pkey PRIMARY KEY (id);

--
-- Name: telefon_anrufe telefon_anrufe_extern_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.telefon_anrufe
    ADD CONSTRAINT telefon_anrufe_extern_id_key UNIQUE (extern_id);

--
-- Name: telefon_anrufe telefon_anrufe_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.telefon_anrufe
    ADD CONSTRAINT telefon_anrufe_pkey PRIMARY KEY (id);

--
-- Name: telefon_einstellungen telefon_einstellungen_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.telefon_einstellungen
    ADD CONSTRAINT telefon_einstellungen_pkey PRIMARY KEY (id);

--
-- Name: textbausteine textbausteine_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.textbausteine
    ADD CONSTRAINT textbausteine_pkey PRIMARY KEY (id);

--
-- Name: time_entries time_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_pkey PRIMARY KEY (id);

--
-- Name: tour_assignments tour_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_assignments
    ADD CONSTRAINT tour_assignments_pkey PRIMARY KEY (id);

--
-- Name: tour_assignments tour_assignments_tour_id_employee_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_assignments
    ADD CONSTRAINT tour_assignments_tour_id_employee_id_key UNIQUE (tour_id, employee_id);

--
-- Name: tour_plans tour_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_plans
    ADD CONSTRAINT tour_plans_pkey PRIMARY KEY (id);

--
-- Name: tour_stops tour_stops_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_stops
    ADD CONSTRAINT tour_stops_pkey PRIMARY KEY (id);

--
-- Name: tours tours_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tours
    ADD CONSTRAINT tours_pkey PRIMARY KEY (id);

--
-- Name: transport_orders transport_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_orders
    ADD CONSTRAINT transport_orders_pkey PRIMARY KEY (id);

--
-- Name: vehicles vehicles_license_plate_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_license_plate_key UNIQUE (license_plate);

--
-- Name: vehicles vehicles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_pkey PRIMARY KEY (id);

--
-- Name: vermittler vermittler_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vermittler
    ADD CONSTRAINT vermittler_pkey PRIMARY KEY (id);

--
-- Name: zahlungswarnung_log zahlungswarnung_log_invoice_id_stufe_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zahlungswarnung_log
    ADD CONSTRAINT zahlungswarnung_log_invoice_id_stufe_key UNIQUE (invoice_id, stufe);

--
-- Name: zahlungswarnung_log zahlungswarnung_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zahlungswarnung_log
    ADD CONSTRAINT zahlungswarnung_log_pkey PRIMARY KEY (id);

--
-- Name: zeit_abschnitte zeit_abschnitte_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zeit_abschnitte
    ADD CONSTRAINT zeit_abschnitte_pkey PRIMARY KEY (id);

--
-- Name: zeit_lauf zeit_lauf_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zeit_lauf
    ADD CONSTRAINT zeit_lauf_pkey PRIMARY KEY (employee_id);

--
-- Name: abrechnung_historie_projekt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX abrechnung_historie_projekt_idx ON public.abrechnung_historie USING btree (project_id, created_at DESC);

--
-- Name: abrechnung_historie_rechnung_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX abrechnung_historie_rechnung_idx ON public.abrechnung_historie USING btree (invoice_id, created_at DESC);

--
-- Name: abrechnung_m2_art_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX abrechnung_m2_art_idx ON public.abrechnung_m2 USING btree (art, name);

--
-- Name: aenderungsprotokoll_datensatz_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX aenderungsprotokoll_datensatz_idx ON public.aenderungsprotokoll USING btree (datensatz_id);

--
-- Name: aenderungsprotokoll_tabelle_zeit_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX aenderungsprotokoll_tabelle_zeit_idx ON public.aenderungsprotokoll USING btree (tabelle, zeit DESC);

--
-- Name: anfrage_zugaenge_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX anfrage_zugaenge_customer_idx ON public.anfrage_zugaenge USING btree (customer_id);

--
-- Name: anmeldeprotokoll_email_zeit_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX anmeldeprotokoll_email_zeit_idx ON public.anmeldeprotokoll USING btree (email_hash, zeit DESC);

--
-- Name: anmeldeprotokoll_ip_zeit_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX anmeldeprotokoll_ip_zeit_idx ON public.anmeldeprotokoll USING btree (ip, zeit DESC);

--
-- Name: ausschreibungen_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ausschreibungen_customer_idx ON public.ausschreibungen USING btree (customer_id);

--
-- Name: beleg_positionen_artikel_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beleg_positionen_artikel_idx ON public.materialbeleg_positionen USING btree (inventory_id);

--
-- Name: beleg_positionen_beleg_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX beleg_positionen_beleg_idx ON public.materialbeleg_positionen USING btree (beleg_id);

--
-- Name: bestand_lagerort_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bestand_lagerort_idx ON public.bestand USING btree (lagerort_id);

--
-- Name: cad_projekte_projektnummer_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX cad_projekte_projektnummer_uq ON public.cad_projekte USING btree (upper(projektnummer));

--
-- Name: customers_alt_nummer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX customers_alt_nummer_idx ON public.customers USING btree (alt_nummer) WHERE (alt_nummer IS NOT NULL);

--
-- Name: customers_kundennummer_uniq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX customers_kundennummer_uniq ON public.customers USING btree (kundennummer) WHERE (kundennummer IS NOT NULL);

--
-- Name: dispo_aend_einsatz_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_aend_einsatz_idx ON public.dispo_aenderungen USING btree (einsatz_id);

--
-- Name: dispo_aufg_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_aufg_status_idx ON public.dispo_aufgaben USING btree (status);

--
-- Name: dispo_einsaetze_datum_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_einsaetze_datum_idx ON public.dispo_einsaetze USING btree (datum);

--
-- Name: dispo_einsaetze_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_einsaetze_project_idx ON public.dispo_einsaetze USING btree (project_id);

--
-- Name: dispo_einsaetze_tour_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_einsaetze_tour_idx ON public.dispo_einsaetze USING btree (tour_id) WHERE (tour_id IS NOT NULL);

--
-- Name: dispo_mat_einsatz_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_mat_einsatz_idx ON public.dispo_materialbewegungen USING btree (einsatz_id);

--
-- Name: dispo_mat_inventory_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_mat_inventory_idx ON public.dispo_materialbewegungen USING btree (inventory_id);

--
-- Name: dispo_res_einsatz_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_res_einsatz_idx ON public.dispo_einsatz_ressourcen USING btree (einsatz_id);

--
-- Name: dispo_res_employee_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_res_employee_idx ON public.dispo_einsatz_ressourcen USING btree (employee_id) WHERE (employee_id IS NOT NULL);

--
-- Name: dispo_res_vehicle_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dispo_res_vehicle_idx ON public.dispo_einsatz_ressourcen USING btree (vehicle_id) WHERE (vehicle_id IS NOT NULL);

--
-- Name: employees_kolonne_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX employees_kolonne_idx ON public.employees USING btree (kolonne_id) WHERE (kolonne_id IS NOT NULL);

--
-- Name: employees_personalnummer_eindeutig; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX employees_personalnummer_eindeutig ON public.employees USING btree (personalnummer) WHERE (personalnummer IS NOT NULL);

--
-- Name: externe_anfragen_abgabe_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX externe_anfragen_abgabe_idx ON public.externe_anfragen USING btree (abgabedatum) WHERE (abgabedatum IS NOT NULL);

--
-- Name: externe_anfragen_abgabedatum_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX externe_anfragen_abgabedatum_idx ON public.externe_anfragen USING btree (abgabedatum) WHERE (abgabedatum IS NOT NULL);

--
-- Name: externe_anfragen_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX externe_anfragen_customer_idx ON public.externe_anfragen USING btree (customer_id);

--
-- Name: externe_anfragen_dateien_anfrage_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX externe_anfragen_dateien_anfrage_idx ON public.externe_anfragen_dateien USING btree (anfrage_id);

--
-- Name: externe_anfragen_protokoll_anfrage_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX externe_anfragen_protokoll_anfrage_idx ON public.externe_anfragen_protokoll USING btree (anfrage_id, zeitpunkt);

--
-- Name: externe_anfragen_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX externe_anfragen_status_idx ON public.externe_anfragen USING btree (status);

--
-- Name: fahrzeug_dokumente_fahrzeug_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fahrzeug_dokumente_fahrzeug_idx ON public.fahrzeug_dokumente USING btree (fahrzeug_id, created_at);

--
-- Name: fahrzeug_fristen_fahrzeug_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fahrzeug_fristen_fahrzeug_idx ON public.fahrzeug_fristen USING btree (fahrzeug_id, faellig_am);

--
-- Name: fahrzeug_fristen_termin_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fahrzeug_fristen_termin_idx ON public.fahrzeug_fristen USING btree (termin_datum);

--
-- Name: faktura_idempotenz_alter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX faktura_idempotenz_alter_idx ON public.faktura_idempotenz USING btree (status, aktualisiert_am);

--
-- Name: gewicht_messungen_material_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX gewicht_messungen_material_idx ON public.gewicht_messungen USING btree (material_id, gemessen_am DESC);

--
-- Name: gewicht_messungen_projekt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX gewicht_messungen_projekt_idx ON public.gewicht_messungen USING btree (project_id);

--
-- Name: idx_abrechnungsposten_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_abrechnungsposten_projekt ON public.abrechnungsposten USING btree (project_id, status, created_at DESC);

--
-- Name: idx_absences_dates; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_absences_dates ON public.absences USING btree (start_date, end_date);

--
-- Name: idx_absences_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_absences_employee ON public.absences USING btree (employee_id);

--
-- Name: idx_absences_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_absences_type ON public.absences USING btree (type);

--
-- Name: idx_aufgaben_faellig; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_aufgaben_faellig ON public.aufgaben USING btree (faellig) WHERE (erledigt = false);

--
-- Name: idx_aufgaben_zugewiesen; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_aufgaben_zugewiesen ON public.aufgaben USING btree (zugewiesen_an) WHERE (erledigt = false);

--
-- Name: idx_ausschreibung_dateien_ausschreibung; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ausschreibung_dateien_ausschreibung ON public.ausschreibung_dateien USING btree (ausschreibung_id);

--
-- Name: idx_ausschreibungen_frist; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ausschreibungen_frist ON public.ausschreibungen USING btree (angebotsfrist);

--
-- Name: idx_besuche_tag; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_besuche_tag ON public.besuche USING btree (tag);

--
-- Name: idx_betriebskalender_von; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_betriebskalender_von ON public.betriebskalender USING btree (von);

--
-- Name: idx_buchhaltung_buchungen_datum; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_buchhaltung_buchungen_datum ON public.buchhaltung_buchungen USING btree (belegdatum, created_at);

--
-- Name: idx_cad_projekt_staende_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cad_projekt_staende_projekt ON public.cad_projekt_staende USING btree (cad_projekt_id, revision DESC);

--
-- Name: idx_cad_projekte_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cad_projekte_customer ON public.cad_projekte USING btree (customer_id) WHERE (customer_id IS NOT NULL);

--
-- Name: idx_cad_projekte_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cad_projekte_project ON public.cad_projekte USING btree (project_id) WHERE (project_id IS NOT NULL);

--
-- Name: idx_cad_projekte_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cad_projekte_updated ON public.cad_projekte USING btree (updated_at DESC);

--
-- Name: idx_cad_projektnummer_log_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cad_projektnummer_log_projekt ON public.cad_projektnummer_log USING btree (cad_projekt_id, created_at DESC);

--
-- Name: idx_cad_projektnummer_verwendung_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cad_projektnummer_verwendung_projekt ON public.cad_projektnummer_verwendung USING btree (cad_projekt_id, created_at);

--
-- Name: idx_cad_verknuepfung_log_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cad_verknuepfung_log_projekt ON public.cad_projekt_verknuepfung_log USING btree (cad_projekt_id, created_at);

--
-- Name: idx_customer_contacts_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_contacts_customer ON public.customer_contacts USING btree (customer_id);

--
-- Name: idx_customer_emails_kunde; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_emails_kunde ON public.customer_emails USING btree (customer_id, datum DESC);

--
-- Name: idx_customers_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_name ON public.customers USING btree (name);

--
-- Name: idx_delivery_notes_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_customer ON public.delivery_notes USING btree (customer_id);

--
-- Name: idx_delivery_notes_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_notes_project ON public.delivery_notes USING btree (project_id);

--
-- Name: idx_dispo_einsaetze_arbeitsauftrag; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dispo_einsaetze_arbeitsauftrag ON public.dispo_einsaetze USING btree (arbeitsauftrags_nr) WHERE (arbeitsauftrags_nr IS NOT NULL);

--
-- Name: idx_drivers_employee_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_drivers_employee_id ON public.drivers USING btree (employee_id);

--
-- Name: idx_eingangsrechnungen_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_eingangsrechnungen_projekt ON public.eingangsrechnungen USING btree (project_id, rechnungsdatum DESC);

--
-- Name: idx_email_log_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_log_customer ON public.email_log USING btree (customer_id, sent_at DESC);

--
-- Name: idx_email_log_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_log_project_id ON public.email_log USING btree (project_id);

--
-- Name: idx_email_log_sent_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_log_sent_at ON public.email_log USING btree (sent_at);

--
-- Name: idx_employee_darlehen_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_darlehen_employee ON public.employee_darlehen USING btree (employee_id);

--
-- Name: idx_employee_darlehen_ereignisse_darlehen; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_darlehen_ereignisse_darlehen ON public.employee_darlehen_ereignisse USING btree (darlehen_id, datum);

--
-- Name: idx_employee_documents_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_documents_employee ON public.employee_documents USING btree (employee_id);

--
-- Name: idx_employee_documents_gueltig; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_documents_gueltig ON public.employee_documents USING btree (gueltig_bis);

--
-- Name: idx_employee_erstellte_dokumente_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_erstellte_dokumente_employee ON public.employee_erstellte_dokumente USING btree (employee_id, created_at DESC);

--
-- Name: idx_employee_notes_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_notes_employee ON public.employee_notes USING btree (employee_id, created_at DESC);

--
-- Name: idx_employee_pfaendungen_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_pfaendungen_employee ON public.employee_pfaendungen USING btree (employee_id);

--
-- Name: idx_employee_sachbezuege_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_sachbezuege_employee ON public.employee_sachbezuege USING btree (employee_id, ab_monat);

--
-- Name: idx_employee_skills_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_skills_employee ON public.employee_skills USING btree (employee_id);

--
-- Name: idx_employee_sonderzahlungen_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_sonderzahlungen_employee ON public.employee_sonderzahlungen USING btree (employee_id, monat);

--
-- Name: idx_employee_wages_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_wages_employee ON public.employee_wages USING btree (employee_id, gueltig_ab DESC);

--
-- Name: idx_employees_role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employees_role ON public.employees USING btree (role);

--
-- Name: idx_employees_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employees_status ON public.employees USING btree (status);

--
-- Name: idx_employees_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employees_user_id ON public.employees USING btree (user_id);

--
-- Name: idx_firmen_dokumente_gueltig; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_firmen_dokumente_gueltig ON public.firmen_dokumente USING btree (gueltig_bis);

--
-- Name: idx_firmen_dokumente_kategorie; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_firmen_dokumente_kategorie ON public.firmen_dokumente USING btree (kategorie);

--
-- Name: idx_freie_angebote_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_freie_angebote_customer ON public.freie_angebote USING btree (customer_id);

--
-- Name: idx_freie_angebote_nummer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_freie_angebote_nummer ON public.freie_angebote USING btree (nummer);

--
-- Name: idx_freie_angebote_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_freie_angebote_project ON public.freie_angebote USING btree (project_id);

--
-- Name: idx_freie_angebote_token; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_freie_angebote_token ON public.freie_angebote USING btree (annahme_token) WHERE (annahme_token IS NOT NULL);

--
-- Name: idx_fremd_angebote_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fremd_angebote_project ON public.fremd_angebote USING btree (project_id);

--
-- Name: idx_geruest_abschnitte_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_geruest_abschnitte_projekt ON public.geruest_abschnitte USING btree (project_id);

--
-- Name: idx_geruest_ereignisse_abschnitt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_geruest_ereignisse_abschnitt ON public.geruest_abschnitt_ereignisse USING btree (abschnitt_id, created_at DESC);

--
-- Name: idx_geruest_ereignisse_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_geruest_ereignisse_projekt ON public.geruest_abschnitt_ereignisse USING btree (project_id, created_at DESC);

--
-- Name: idx_gps_vehicle_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_gps_vehicle_time ON public.gps_tracking USING btree (vehicle_id, created_at DESC);

--
-- Name: idx_impact_events_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_impact_events_created ON public.impact_events USING btree (created_at);

--
-- Name: idx_impact_events_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_impact_events_event ON public.impact_events USING btree (event);

--
-- Name: idx_inventory_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_category ON public.inventory USING btree (category);

--
-- Name: idx_inventory_sku; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_sku ON public.inventory USING btree (sku);

--
-- Name: idx_inventory_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_status ON public.inventory USING btree (is_active);

--
-- Name: idx_invoice_attachments_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_attachments_invoice ON public.invoice_attachments USING btree (invoice_id, created_at);

--
-- Name: idx_invoice_dispatches_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_dispatches_customer ON public.invoice_dispatches USING btree (customer_id, created_at DESC);

--
-- Name: idx_invoice_dispatches_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_dispatches_invoice ON public.invoice_dispatches USING btree (invoice_id, created_at DESC);

--
-- Name: idx_invoice_dispatches_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_dispatches_number ON public.invoice_dispatches USING btree (invoice_number);

--
-- Name: idx_invoice_drafts_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_drafts_updated ON public.invoice_drafts USING btree (updated_at DESC);

--
-- Name: idx_invoice_freigabe_override_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_freigabe_override_project ON public.invoice_freigabe_override USING btree (project_id);

--
-- Name: idx_invoice_payments_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_payments_invoice ON public.invoice_payments USING btree (invoice_id);

--
-- Name: idx_invoice_pruef_links_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_pruef_links_invoice ON public.invoice_pruef_links USING btree (invoice_id);

--
-- Name: idx_invoice_pruefungen_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoice_pruefungen_invoice ON public.invoice_pruefungen USING btree (invoice_id, geprueft_am DESC);

--
-- Name: idx_invoices_customer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_customer_id ON public.invoices USING btree (customer_id);

--
-- Name: idx_ki_jobs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ki_jobs_status ON public.ki_jobs USING btree (status, erstellt_am);

--
-- Name: idx_lead_termine_datum; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lead_termine_datum ON public.lead_termine USING btree (datum);

--
-- Name: idx_lieferanten_bestellungen_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lieferanten_bestellungen_project ON public.lieferanten_bestellungen USING btree (project_id, created_at DESC);

--
-- Name: idx_material_rental_abrechnungen_rental; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_material_rental_abrechnungen_rental ON public.material_rental_abrechnungen USING btree (rental_id, bis);

--
-- Name: idx_material_rentals_kunde; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_material_rentals_kunde ON public.material_rentals USING btree (customer_id);

--
-- Name: idx_material_rentals_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_material_rentals_status ON public.material_rentals USING btree (status, created_at DESC);

--
-- Name: idx_material_sales_art; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_material_sales_art ON public.material_sales USING btree (art, created_at DESC);

--
-- Name: idx_material_sales_kunde; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_material_sales_kunde ON public.material_sales USING btree (customer_id);

--
-- Name: idx_material_sales_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_material_sales_status ON public.material_sales USING btree (status, created_at DESC);

--
-- Name: idx_nwd_jobs_urn; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nwd_jobs_urn ON public.nwd_jobs USING btree (aps_urn);

--
-- Name: idx_nwd_jobs_user_zeit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nwd_jobs_user_zeit ON public.nwd_jobs USING btree (user_id, erstellt_am DESC);

--
-- Name: idx_nwd_jobs_zeit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nwd_jobs_zeit ON public.nwd_jobs USING btree (erstellt_am DESC);

--
-- Name: idx_payroll_documents_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payroll_documents_employee ON public.payroll_documents USING btree (employee_id);

--
-- Name: idx_project_access_tokens_token; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_access_tokens_token ON public.project_access_tokens USING btree (token);

--
-- Name: idx_project_assignments_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_assignments_employee ON public.project_assignments USING btree (employee_id);

--
-- Name: idx_project_assignments_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_assignments_project ON public.project_assignments USING btree (project_id);

--
-- Name: idx_project_events_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_events_project_id ON public.project_events USING btree (project_id);

--
-- Name: idx_project_events_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_events_status ON public.project_events USING btree (status);

--
-- Name: idx_project_events_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_events_type ON public.project_events USING btree (type);

--
-- Name: idx_project_freimeldungen_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_freimeldungen_projekt ON public.project_freimeldungen USING btree (project_id, status, created_at DESC);

--
-- Name: idx_project_genehmigungen_bis; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_genehmigungen_bis ON public.project_genehmigungen USING btree (gueltig_bis) WHERE (erledigt = false);

--
-- Name: idx_project_genehmigungen_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_genehmigungen_projekt ON public.project_genehmigungen USING btree (project_id);

--
-- Name: idx_project_mappe_links_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_mappe_links_project ON public.project_mappe_links USING btree (project_id);

--
-- Name: idx_project_mappe_reiter_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_mappe_reiter_projekt ON public.project_mappe_reiter USING btree (project_id);

--
-- Name: idx_project_media_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_media_session ON public.project_media USING btree (session_id) WHERE (project_id IS NULL);

--
-- Name: idx_project_media_source_format; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_media_source_format ON public.project_media USING btree (((metadata ->> 'source_format'::text))) WHERE (metadata ? 'source_format'::text);

--
-- Name: idx_project_meldungen_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_meldungen_projekt ON public.project_meldungen USING btree (project_id, aktiv);

--
-- Name: idx_project_stand_links_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_stand_links_project ON public.project_stand_links USING btree (project_id);

--
-- Name: idx_project_statiker_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_statiker_user ON public.project_statiker USING btree (user_id);

--
-- Name: idx_project_versions_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_versions_project_id ON public.project_versions USING btree (project_id, version_number DESC);

--
-- Name: idx_project_view_links_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_view_links_project ON public.project_view_links USING btree (project_id);

--
-- Name: idx_projects_customer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_projects_customer_id ON public.projects USING btree (customer_id);

--
-- Name: idx_projekt_vermittler_vermittler; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_projekt_vermittler_vermittler ON public.projekt_vermittler USING btree (vermittler_id);

--
-- Name: idx_rwe_positionen_einsatz; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rwe_positionen_einsatz ON public.rwe_einsatz_positionen USING btree (einsatz_id, sort);

--
-- Name: idx_rwe_regiezettel_einsatz; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rwe_regiezettel_einsatz ON public.rwe_regiezettel USING btree (einsatz_id, datum);

--
-- Name: idx_site_stock_inventory; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_site_stock_inventory ON public.site_stock USING btree (inventory_id);

--
-- Name: idx_site_stock_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_site_stock_project ON public.site_stock USING btree (project_id);

--
-- Name: idx_spesen_tage_datum; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_spesen_tage_datum ON public.spesen_tage USING btree (work_date);

--
-- Name: idx_statik_dokumente_projekt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_statik_dokumente_projekt ON public.statik_dokumente USING btree (project_id, created_at DESC);

--
-- Name: idx_time_entries_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_time_entries_date ON public.time_entries USING btree (work_date DESC);

--
-- Name: idx_time_entries_employee_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_time_entries_employee_date ON public.time_entries USING btree (employee_id, work_date DESC);

--
-- Name: idx_tour_assignments_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tour_assignments_employee ON public.tour_assignments USING btree (employee_id);

--
-- Name: idx_tour_assignments_tour; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tour_assignments_tour ON public.tour_assignments USING btree (tour_id);

--
-- Name: idx_tour_plans_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tour_plans_date ON public.tour_plans USING btree (planned_date);

--
-- Name: idx_tour_plans_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tour_plans_project ON public.tour_plans USING btree (project_id);

--
-- Name: idx_tour_plans_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tour_plans_status ON public.tour_plans USING btree (status);

--
-- Name: idx_tour_stops_tour; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tour_stops_tour ON public.tour_stops USING btree (tour_id);

--
-- Name: idx_tours_planned_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tours_planned_date ON public.tours USING btree (planned_date);

--
-- Name: idx_transactions_inventory; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_inventory ON public.inventory_transactions USING btree (inventory_id);

--
-- Name: idx_transactions_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transactions_project ON public.inventory_transactions USING btree (project_id);

--
-- Name: idx_transport_orders_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transport_orders_date ON public.transport_orders USING btree (planned_date);

--
-- Name: idx_transport_orders_from; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transport_orders_from ON public.transport_orders USING btree (from_project_id);

--
-- Name: idx_transport_orders_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transport_orders_status ON public.transport_orders USING btree (status);

--
-- Name: idx_transport_orders_to; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transport_orders_to ON public.transport_orders USING btree (to_project_id);

--
-- Name: idx_zeit_abschnitte_tag; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_zeit_abschnitte_tag ON public.zeit_abschnitte USING btree (work_date, employee_id);

--
-- Name: import_protokolle_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX import_protokolle_created_idx ON public.import_protokolle USING btree (created_at DESC);

--
-- Name: import_zeilen_lauf_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX import_zeilen_lauf_idx ON public.import_zeilen USING btree (import_lauf_id, ergebnis);

--
-- Name: inventory_katalog_artikel_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_katalog_artikel_idx ON public.inventory USING btree (katalog_artikel_id) WHERE (katalog_artikel_id IS NOT NULL);

--
-- Name: invoice_archive_invoice_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoice_archive_invoice_idx ON public.invoice_archive USING btree (invoice_id);

--
-- Name: invoices_bauabschnitt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoices_bauabschnitt_idx ON public.invoices USING btree (project_id, bauabschnitt);

--
-- Name: invoices_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoices_date_idx ON public.invoices USING btree (invoice_date);

--
-- Name: invoices_geruest_nr_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoices_geruest_nr_idx ON public.invoices USING btree (geruest_nr);

--
-- Name: invoices_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoices_project_idx ON public.invoices USING btree (project_id);

--
-- Name: invoices_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoices_status_idx ON public.invoices USING btree (status);

--
-- Name: kalender_teilnehmer_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kalender_teilnehmer_user_idx ON public.kalender_teilnehmer USING btree (user_id);

--
-- Name: kalender_termine_ersteller_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kalender_termine_ersteller_idx ON public.kalender_termine USING btree (erstellt_von);

--
-- Name: kalender_termine_zeitraum_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kalender_termine_zeitraum_idx ON public.kalender_termine USING btree (von, bis);

--
-- Name: katalog_artikel_eindeutig; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX katalog_artikel_eindeutig ON public.katalog_artikel USING btree (hersteller_id, COALESCE(system_id, '00000000-0000-0000-0000-000000000000'::uuid), artikelnummer_original, COALESCE(dokument_id, '00000000-0000-0000-0000-000000000000'::uuid));

--
-- Name: katalog_artikel_kategorie_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX katalog_artikel_kategorie_idx ON public.katalog_artikel USING btree (kategorie_id);

--
-- Name: katalog_artikel_nr_basis_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX katalog_artikel_nr_basis_idx ON public.katalog_artikel USING btree (artikelnummer_basis);

--
-- Name: katalog_artikel_nr_norm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX katalog_artikel_nr_norm_idx ON public.katalog_artikel USING btree (artikelnummer_normalisiert);

--
-- Name: katalog_artikel_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX katalog_artikel_status_idx ON public.katalog_artikel USING btree (pruefstatus, freigabestatus);

--
-- Name: katalog_artikel_suche_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX katalog_artikel_suche_idx ON public.katalog_artikel USING gin (to_tsvector('german'::regconfig, ((COALESCE(bezeichnung, ''::text) || ' '::text) || COALESCE(gruppe_original, ''::text))));

--
-- Name: katalog_artikel_system_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX katalog_artikel_system_idx ON public.katalog_artikel USING btree (hersteller_id, system_id);

--
-- Name: katalog_historie_artikel_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX katalog_historie_artikel_idx ON public.katalog_artikel_historie USING btree (artikel_id, geaendert_am DESC);

--
-- Name: kolonnen_bauleiter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kolonnen_bauleiter_idx ON public.kolonnen USING btree (bauleiter_id) WHERE (bauleiter_id IS NOT NULL);

--
-- Name: kunden_notizen_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kunden_notizen_customer_idx ON public.kunden_notizen USING btree (customer_id, datum DESC);

--
-- Name: kunden_notizen_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kunden_notizen_project_idx ON public.kunden_notizen USING btree (project_id);

--
-- Name: kunden_unterlagen_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kunden_unterlagen_customer_idx ON public.kunden_unterlagen USING btree (customer_id);

--
-- Name: lagerorte_baustelle_eindeutig; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX lagerorte_baustelle_eindeutig ON public.lagerorte USING btree (project_id) WHERE (typ = 'baustelle'::text);

--
-- Name: lagerorte_fahrzeug_eindeutig; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX lagerorte_fahrzeug_eindeutig ON public.lagerorte USING btree (fahrzeug_id) WHERE (fahrzeug_id IS NOT NULL);

--
-- Name: lagerorte_parent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lagerorte_parent_idx ON public.lagerorte USING btree (parent_id);

--
-- Name: leistungskatalog_sortierung_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leistungskatalog_sortierung_idx ON public.leistungskatalog USING btree (is_active, kategorie, sortierung, bezeichnung);

--
-- Name: materialbelege_ein_storno; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX materialbelege_ein_storno ON public.materialbelege USING btree (storno_von) WHERE (storno_von IS NOT NULL);

--
-- Name: materialbelege_projekt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX materialbelege_projekt_idx ON public.materialbelege USING btree (project_id, gebucht_am DESC);

--
-- Name: materialbelege_referenz_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX materialbelege_referenz_idx ON public.materialbelege USING btree (referenz_typ, referenz_id);

--
-- Name: projects_abgabe_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projects_abgabe_idx ON public.projects USING btree (abgabedatum) WHERE (abgabedatum IS NOT NULL);

--
-- Name: projects_alt_nummer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projects_alt_nummer_idx ON public.projects USING btree (alt_nummer) WHERE (alt_nummer IS NOT NULL);

--
-- Name: projects_archiviert_am_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projects_archiviert_am_idx ON public.projects USING btree (archiviert_am) WHERE (archiviert_am IS NOT NULL);

--
-- Name: projekt_lv_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projekt_lv_project_idx ON public.projekt_lv USING btree (project_id, version DESC);

--
-- Name: regieberichte_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX regieberichte_project_idx ON public.regieberichte USING btree (project_id);

--
-- Name: regieberichte_rechnung_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX regieberichte_rechnung_idx ON public.regieberichte USING btree (rechnung_id);

--
-- Name: rwe_termin_pruefungen_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX rwe_termin_pruefungen_status_idx ON public.rwe_termin_pruefungen USING btree (status, lfd_nr);

--
-- Name: rwe_termine_start_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX rwe_termine_start_idx ON public.rwe_termine USING btree (aufbau_start);

--
-- Name: steuerberater_pakete_erstellt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX steuerberater_pakete_erstellt_idx ON public.steuerberater_pakete USING btree (erstellt_am DESC);

--
-- Name: sub_entries_datum_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sub_entries_datum_idx ON public.subcontractor_entries USING btree (datum);

--
-- Name: sub_entries_sub_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sub_entries_sub_idx ON public.subcontractor_entries USING btree (subcontractor_id);

--
-- Name: taeglicher_einsatz_datum_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX taeglicher_einsatz_datum_idx ON public.taeglicher_einsatz USING btree (einsatz_datum);

--
-- Name: taeglicher_einsatz_projekt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX taeglicher_einsatz_projekt_idx ON public.taeglicher_einsatz USING btree (project_id) WHERE (project_id IS NOT NULL);

--
-- Name: telefon_anrufe_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX telefon_anrufe_customer_idx ON public.telefon_anrufe USING btree (customer_id);

--
-- Name: telefon_anrufe_zeit_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX telefon_anrufe_zeit_idx ON public.telefon_anrufe USING btree (begonnen_am DESC);

--
-- Name: time_entries_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX time_entries_project_idx ON public.time_entries USING btree (project_id) WHERE (project_id IS NOT NULL);

--
-- Name: uq_abrechnungsposten_eingangsrechnung; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_abrechnungsposten_eingangsrechnung ON public.abrechnungsposten USING btree (eingangsrechnung_id) WHERE ((eingangsrechnung_id IS NOT NULL) AND (status <> 'verworfen'::text));

--
-- Name: uq_abrechnungsposten_genehmigung; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_abrechnungsposten_genehmigung ON public.abrechnungsposten USING btree (genehmigung_id) WHERE ((genehmigung_id IS NOT NULL) AND (status <> 'verworfen'::text));

--
-- Name: uq_buchhaltung_storno_einmal; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_buchhaltung_storno_einmal ON public.buchhaltung_buchungen USING btree (storno_von) WHERE (storno_von IS NOT NULL);

--
-- Name: uq_invoice_payments_request_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_invoice_payments_request_key ON public.invoice_payments USING btree (request_key) WHERE (request_key IS NOT NULL);

--
-- Name: abrechnung_historie abrechnung_historie_schutz; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER abrechnung_historie_schutz BEFORE DELETE OR UPDATE ON public.abrechnung_historie FOR EACH ROW EXECUTE FUNCTION public.abrechnung_historie_unveraenderbar();

--
-- Name: invoices faktura_gutschrift_abgleich_del; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER faktura_gutschrift_abgleich_del AFTER DELETE ON public.invoices FOR EACH ROW WHEN ((old.invoice_type = 'gutschrift'::text)) EXECUTE FUNCTION public.faktura_gutschrift_trigger();

--
-- Name: invoices faktura_gutschrift_abgleich_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER faktura_gutschrift_abgleich_ins AFTER INSERT ON public.invoices FOR EACH ROW WHEN ((new.invoice_type = 'gutschrift'::text)) EXECUTE FUNCTION public.faktura_gutschrift_trigger();

--
-- Name: invoices faktura_gutschrift_abgleich_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER faktura_gutschrift_abgleich_upd AFTER UPDATE OF status, gross_amount, reference_invoice_number, invoice_type ON public.invoices FOR EACH ROW WHEN (((old.invoice_type = 'gutschrift'::text) OR (new.invoice_type = 'gutschrift'::text))) EXECUTE FUNCTION public.faktura_gutschrift_trigger();

--
-- Name: inventory inventory_spiegeln_aenderung; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_spiegeln_aenderung AFTER UPDATE OF quantity ON public.inventory FOR EACH ROW WHEN ((new.quantity IS DISTINCT FROM old.quantity)) EXECUTE FUNCTION public.trg_inventory_spiegeln();

--
-- Name: inventory inventory_spiegeln_neu; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_spiegeln_neu AFTER INSERT ON public.inventory FOR EACH ROW WHEN ((new.quantity > 0)) EXECUTE FUNCTION public.trg_inventory_spiegeln();

--
-- Name: invoice_archive invoice_archive_kein_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_archive_kein_truncate BEFORE TRUNCATE ON public.invoice_archive FOR EACH STATEMENT EXECUTE FUNCTION public.invoice_archive_unveraenderbar();

--
-- Name: invoice_archive invoice_archive_kein_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_archive_kein_update BEFORE DELETE OR UPDATE ON public.invoice_archive FOR EACH ROW EXECUTE FUNCTION public.invoice_archive_unveraenderbar();

--
-- Name: katalog_artikel katalog_artikel_schutz_trg; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER katalog_artikel_schutz_trg BEFORE INSERT OR UPDATE ON public.katalog_artikel FOR EACH ROW EXECUTE FUNCTION public.katalog_artikel_schutz();

--
-- Name: katalog_artikel katalog_artikel_verlauf_trg; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER katalog_artikel_verlauf_trg AFTER INSERT OR UPDATE ON public.katalog_artikel FOR EACH ROW EXECUTE FUNCTION public.katalog_artikel_verlauf();

--
-- Name: materialbeleg_positionen materialbeleg_positionen_schutz; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER materialbeleg_positionen_schutz BEFORE DELETE OR UPDATE ON public.materialbeleg_positionen FOR EACH ROW EXECUTE FUNCTION public.beleg_unveraenderlich();

--
-- Name: materialbelege materialbelege_schutz; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER materialbelege_schutz BEFORE DELETE OR UPDATE ON public.materialbelege FOR EACH ROW EXECUTE FUNCTION public.beleg_unveraenderlich();

--
-- Name: customers protokoll_customers; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER protokoll_customers AFTER INSERT OR DELETE OR UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.protokolliere_aenderung();

--
-- Name: employees protokoll_employees; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER protokoll_employees AFTER INSERT OR DELETE OR UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.protokolliere_aenderung();

--
-- Name: freie_angebote protokoll_freie_angebote; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER protokoll_freie_angebote AFTER INSERT OR DELETE OR UPDATE ON public.freie_angebote FOR EACH ROW EXECUTE FUNCTION public.protokolliere_aenderung();

--
-- Name: fremd_angebote protokoll_fremd_angebote; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER protokoll_fremd_angebote AFTER INSERT OR DELETE OR UPDATE ON public.fremd_angebote FOR EACH ROW EXECUTE FUNCTION public.protokolliere_aenderung();

--
-- Name: invoices protokoll_invoices; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER protokoll_invoices AFTER INSERT OR DELETE OR UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.protokolliere_aenderung();

--
-- Name: profiles protokoll_profiles; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER protokoll_profiles AFTER INSERT OR DELETE OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.protokolliere_aenderung();

--
-- Name: projects protokoll_projects; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER protokoll_projects AFTER INSERT OR DELETE OR UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.protokolliere_aenderung();

--
-- Name: site_stock site_stock_spiegeln; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER site_stock_spiegeln AFTER INSERT OR DELETE OR UPDATE OF quantity, reserved_quantity, inventory_id, project_id ON public.site_stock FOR EACH ROW EXECUTE FUNCTION public.trg_site_stock_spiegeln();

--
-- Name: buchhaltung_buchungen trg_buchhaltung_pruefe; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_buchhaltung_pruefe BEFORE INSERT ON public.buchhaltung_buchungen FOR EACH ROW EXECUTE FUNCTION public.buchhaltung_pruefe_buchung();

--
-- Name: buchhaltung_buchungen trg_buchhaltung_unveraenderlich; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_buchhaltung_unveraenderlich BEFORE DELETE OR UPDATE ON public.buchhaltung_buchungen FOR EACH ROW EXECUTE FUNCTION public.buchhaltung_unveraenderlich();

--
-- Name: cad_projektnummer_log trg_cad_log_leeren; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_log_leeren BEFORE TRUNCATE ON public.cad_projektnummer_log FOR EACH STATEMENT EXECUTE FUNCTION public.cad_protokoll_unveraenderbar();

--
-- Name: cad_projektnummer_log trg_cad_log_unveraenderbar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_log_unveraenderbar BEFORE DELETE OR UPDATE ON public.cad_projektnummer_log FOR EACH ROW EXECUTE FUNCTION public.cad_protokoll_unveraenderbar();

--
-- Name: cad_projekte trg_cad_projekt_loeschen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_projekt_loeschen BEFORE DELETE ON public.cad_projekte FOR EACH ROW EXECUTE FUNCTION public.cad_projekt_loeschen_pruefen();

--
-- Name: cad_projekte trg_cad_projektnummer_protokoll; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_projektnummer_protokoll AFTER UPDATE OF projektnummer ON public.cad_projekte FOR EACH ROW EXECUTE FUNCTION public.cad_projektnummer_protokoll();

--
-- Name: cad_projekte trg_cad_projektnummer_sperre; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_projektnummer_sperre BEFORE UPDATE ON public.cad_projekte FOR EACH ROW EXECUTE FUNCTION public.cad_projektnummer_sperre_pruefen();

--
-- Name: cad_projekte trg_cad_projektnummer_vergeben; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_projektnummer_vergeben BEFORE INSERT ON public.cad_projekte FOR EACH ROW EXECUTE FUNCTION public.cad_projektnummer_vergeben();

--
-- Name: cad_projekt_verknuepfung_log trg_cad_verknuepfung_log_leeren; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_verknuepfung_log_leeren BEFORE TRUNCATE ON public.cad_projekt_verknuepfung_log FOR EACH STATEMENT EXECUTE FUNCTION public.cad_protokoll_unveraenderbar();

--
-- Name: cad_projekt_verknuepfung_log trg_cad_verknuepfung_log_unveraenderbar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_verknuepfung_log_unveraenderbar BEFORE DELETE OR UPDATE ON public.cad_projekt_verknuepfung_log FOR EACH ROW EXECUTE FUNCTION public.cad_protokoll_unveraenderbar();

--
-- Name: cad_projekte trg_cad_verknuepfung_protokollieren; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_verknuepfung_protokollieren AFTER INSERT OR UPDATE OF project_id ON public.cad_projekte FOR EACH ROW EXECUTE FUNCTION public.cad_verknuepfung_protokollieren();

--
-- Name: cad_projektnummer_verwendung trg_cad_verwendung_leeren; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_verwendung_leeren BEFORE TRUNCATE ON public.cad_projektnummer_verwendung FOR EACH STATEMENT EXECUTE FUNCTION public.cad_protokoll_unveraenderbar();

--
-- Name: cad_projektnummer_verwendung trg_cad_verwendung_unveraenderbar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cad_verwendung_unveraenderbar BEFORE DELETE OR UPDATE ON public.cad_projektnummer_verwendung FOR EACH ROW EXECUTE FUNCTION public.cad_protokoll_unveraenderbar();

--
-- Name: material_rentals trg_material_rentals_schutz; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_material_rentals_schutz BEFORE DELETE OR UPDATE ON public.material_rentals FOR EACH ROW EXECUTE FUNCTION public.material_rentals_schutz();

--
-- Name: material_sales trg_material_sales_schutz; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_material_sales_schutz BEFORE DELETE OR UPDATE ON public.material_sales FOR EACH ROW EXECUTE FUNCTION public.material_sales_schutz();

--
-- Name: absences update_absences_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_absences_updated_at BEFORE UPDATE ON public.absences FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

--
-- Name: employees update_employees_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_employees_updated_at BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

--
-- Name: inventory update_inventory_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_inventory_updated_at BEFORE UPDATE ON public.inventory FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

--
-- Name: site_stock update_site_stock_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_site_stock_updated_at BEFORE UPDATE ON public.site_stock FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

--
-- Name: tour_plans update_tour_plans_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_tour_plans_updated_at BEFORE UPDATE ON public.tour_plans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

--
-- Name: transport_orders update_transport_orders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_transport_orders_updated_at BEFORE UPDATE ON public.transport_orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

--
-- Name: abrechnungsposten abrechnungsposten_abgerechnet_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abrechnungsposten
    ADD CONSTRAINT abrechnungsposten_abgerechnet_invoice_id_fkey FOREIGN KEY (abgerechnet_invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;

--
-- Name: abrechnungsposten abrechnungsposten_bezug_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abrechnungsposten
    ADD CONSTRAINT abrechnungsposten_bezug_invoice_id_fkey FOREIGN KEY (bezug_invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;

--
-- Name: abrechnungsposten abrechnungsposten_eingangsrechnung_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abrechnungsposten
    ADD CONSTRAINT abrechnungsposten_eingangsrechnung_id_fkey FOREIGN KEY (eingangsrechnung_id) REFERENCES public.eingangsrechnungen(id) ON DELETE SET NULL;

--
-- Name: abrechnungsposten abrechnungsposten_genehmigung_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abrechnungsposten
    ADD CONSTRAINT abrechnungsposten_genehmigung_id_fkey FOREIGN KEY (genehmigung_id) REFERENCES public.project_genehmigungen(id) ON DELETE SET NULL;

--
-- Name: abrechnungsposten abrechnungsposten_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abrechnungsposten
    ADD CONSTRAINT abrechnungsposten_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: absences absences_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES auth.users(id);

--
-- Name: absences absences_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

--
-- Name: absences absences_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: ausschreibung_dateien ausschreibung_dateien_ausschreibung_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ausschreibung_dateien
    ADD CONSTRAINT ausschreibung_dateien_ausschreibung_id_fkey FOREIGN KEY (ausschreibung_id) REFERENCES public.ausschreibungen(id) ON DELETE CASCADE;

--
-- Name: ausschreibungen ausschreibungen_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ausschreibungen
    ADD CONSTRAINT ausschreibungen_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: bestand bestand_inventory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bestand
    ADD CONSTRAINT bestand_inventory_id_fkey FOREIGN KEY (inventory_id) REFERENCES public.inventory(id);

--
-- Name: bestand bestand_lagerort_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bestand
    ADD CONSTRAINT bestand_lagerort_id_fkey FOREIGN KEY (lagerort_id) REFERENCES public.lagerorte(id);

--
-- Name: buchhaltung_buchungen buchhaltung_buchungen_storno_von_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.buchhaltung_buchungen
    ADD CONSTRAINT buchhaltung_buchungen_storno_von_fkey FOREIGN KEY (storno_von) REFERENCES public.buchhaltung_buchungen(id);

--
-- Name: cad_projekt_staende cad_projekt_staende_cad_projekt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projekt_staende
    ADD CONSTRAINT cad_projekt_staende_cad_projekt_id_fkey FOREIGN KEY (cad_projekt_id) REFERENCES public.cad_projekte(id) ON DELETE CASCADE;

--
-- Name: cad_projekte cad_projekte_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projekte
    ADD CONSTRAINT cad_projekte_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: cad_projekte cad_projekte_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cad_projekte
    ADD CONSTRAINT cad_projekte_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: customer_contacts customer_contacts_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_contacts
    ADD CONSTRAINT customer_contacts_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;

--
-- Name: customer_emails customer_emails_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_emails
    ADD CONSTRAINT customer_emails_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;

--
-- Name: customer_emails customer_emails_email_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_emails
    ADD CONSTRAINT customer_emails_email_account_id_fkey FOREIGN KEY (email_account_id) REFERENCES public.email_accounts(id) ON DELETE CASCADE;

--
-- Name: delivery_notes delivery_notes_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: delivery_notes delivery_notes_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_notes
    ADD CONSTRAINT delivery_notes_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: dispo_aenderungen dispo_aenderungen_einsatz_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_aenderungen
    ADD CONSTRAINT dispo_aenderungen_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES public.dispo_einsaetze(id) ON DELETE SET NULL;

--
-- Name: dispo_aenderungen dispo_aenderungen_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_aenderungen
    ADD CONSTRAINT dispo_aenderungen_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: dispo_aufgaben dispo_aufgaben_einsatz_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_aufgaben
    ADD CONSTRAINT dispo_aufgaben_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES public.dispo_einsaetze(id) ON DELETE SET NULL;

--
-- Name: dispo_aufgaben dispo_aufgaben_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_aufgaben
    ADD CONSTRAINT dispo_aufgaben_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: dispo_ausnahmen dispo_ausnahmen_einsatz_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_ausnahmen
    ADD CONSTRAINT dispo_ausnahmen_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES public.dispo_einsaetze(id) ON DELETE CASCADE;

--
-- Name: dispo_einsaetze dispo_einsaetze_kolonne_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_einsaetze
    ADD CONSTRAINT dispo_einsaetze_kolonne_id_fkey FOREIGN KEY (kolonne_id) REFERENCES public.kolonnen(id) ON DELETE SET NULL;

--
-- Name: dispo_einsaetze dispo_einsaetze_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_einsaetze
    ADD CONSTRAINT dispo_einsaetze_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: dispo_einsaetze dispo_einsaetze_tour_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_einsaetze
    ADD CONSTRAINT dispo_einsaetze_tour_id_fkey FOREIGN KEY (tour_id) REFERENCES public.tours(id) ON DELETE SET NULL;

--
-- Name: dispo_einsatz_ressourcen dispo_einsatz_ressourcen_einsatz_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_einsatz_ressourcen
    ADD CONSTRAINT dispo_einsatz_ressourcen_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES public.dispo_einsaetze(id) ON DELETE CASCADE;

--
-- Name: dispo_einsatz_ressourcen dispo_einsatz_ressourcen_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_einsatz_ressourcen
    ADD CONSTRAINT dispo_einsatz_ressourcen_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: dispo_einsatz_ressourcen dispo_einsatz_ressourcen_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_einsatz_ressourcen
    ADD CONSTRAINT dispo_einsatz_ressourcen_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE;

--
-- Name: dispo_materialbewegungen dispo_materialbewegungen_einsatz_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_materialbewegungen
    ADD CONSTRAINT dispo_materialbewegungen_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES public.dispo_einsaetze(id) ON DELETE CASCADE;

--
-- Name: dispo_materialbewegungen dispo_materialbewegungen_inventory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_materialbewegungen
    ADD CONSTRAINT dispo_materialbewegungen_inventory_id_fkey FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;

--
-- Name: dispo_sperren dispo_sperren_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_sperren
    ADD CONSTRAINT dispo_sperren_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: dispo_sperren dispo_sperren_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dispo_sperren
    ADD CONSTRAINT dispo_sperren_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE;

--
-- Name: drivers drivers_current_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_current_vehicle_id_fkey FOREIGN KEY (current_vehicle_id) REFERENCES public.vehicles(id) ON DELETE SET NULL;

--
-- Name: drivers drivers_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

--
-- Name: drivers drivers_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

--
-- Name: eingangsrechnungen eingangsrechnungen_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eingangsrechnungen
    ADD CONSTRAINT eingangsrechnungen_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: eingangsrechnungen eingangsrechnungen_subcontractor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eingangsrechnungen
    ADD CONSTRAINT eingangsrechnungen_subcontractor_id_fkey FOREIGN KEY (subcontractor_id) REFERENCES public.subcontractors(id) ON DELETE SET NULL;

--
-- Name: email_accounts email_accounts_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_accounts
    ADD CONSTRAINT email_accounts_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES auth.users(id) ON DELETE CASCADE;

--
-- Name: email_log email_log_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_log
    ADD CONSTRAINT email_log_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: email_log email_log_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_log
    ADD CONSTRAINT email_log_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: email_log email_log_sent_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_log
    ADD CONSTRAINT email_log_sent_by_fkey FOREIGN KEY (sent_by) REFERENCES auth.users(id) ON DELETE SET NULL;

--
-- Name: employee_akte_info employee_akte_info_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_akte_info
    ADD CONSTRAINT employee_akte_info_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_darlehen employee_darlehen_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_darlehen
    ADD CONSTRAINT employee_darlehen_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_darlehen_ereignisse employee_darlehen_ereignisse_darlehen_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_darlehen_ereignisse
    ADD CONSTRAINT employee_darlehen_ereignisse_darlehen_id_fkey FOREIGN KEY (darlehen_id) REFERENCES public.employee_darlehen(id) ON DELETE CASCADE;

--
-- Name: employee_documents employee_documents_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_documents
    ADD CONSTRAINT employee_documents_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_erstellte_dokumente employee_erstellte_dokumente_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_erstellte_dokumente
    ADD CONSTRAINT employee_erstellte_dokumente_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_fahrtgeld employee_fahrtgeld_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_fahrtgeld
    ADD CONSTRAINT employee_fahrtgeld_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_konditionen employee_konditionen_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_konditionen
    ADD CONSTRAINT employee_konditionen_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_notes employee_notes_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_notes
    ADD CONSTRAINT employee_notes_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_personal employee_personal_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_personal
    ADD CONSTRAINT employee_personal_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_pfaendungen employee_pfaendungen_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_pfaendungen
    ADD CONSTRAINT employee_pfaendungen_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_sachbezuege employee_sachbezuege_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_sachbezuege
    ADD CONSTRAINT employee_sachbezuege_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_skills employee_skills_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_skills
    ADD CONSTRAINT employee_skills_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_sonderzahlungen employee_sonderzahlungen_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_sonderzahlungen
    ADD CONSTRAINT employee_sonderzahlungen_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_urlaubsanspruch employee_urlaubsanspruch_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_urlaubsanspruch
    ADD CONSTRAINT employee_urlaubsanspruch_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_urlaubsuebertrag employee_urlaubsuebertrag_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_urlaubsuebertrag
    ADD CONSTRAINT employee_urlaubsuebertrag_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employee_wages employee_wages_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_wages
    ADD CONSTRAINT employee_wages_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: employees employees_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

--
-- Name: employees employees_kolonne_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_kolonne_id_fkey FOREIGN KEY (kolonne_id) REFERENCES public.kolonnen(id) ON DELETE SET NULL;

--
-- Name: employees employees_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);

--
-- Name: employees employees_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id);

--
-- Name: externe_anfragen_dateien externe_anfragen_dateien_anfrage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.externe_anfragen_dateien
    ADD CONSTRAINT externe_anfragen_dateien_anfrage_id_fkey FOREIGN KEY (anfrage_id) REFERENCES public.externe_anfragen(id) ON DELETE CASCADE;

--
-- Name: externe_anfragen_protokoll externe_anfragen_protokoll_anfrage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.externe_anfragen_protokoll
    ADD CONSTRAINT externe_anfragen_protokoll_anfrage_id_fkey FOREIGN KEY (anfrage_id) REFERENCES public.externe_anfragen(id) ON DELETE CASCADE;

--
-- Name: fahrzeug_dokumente fahrzeug_dokumente_fahrzeug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fahrzeug_dokumente
    ADD CONSTRAINT fahrzeug_dokumente_fahrzeug_id_fkey FOREIGN KEY (fahrzeug_id) REFERENCES public.fahrzeuge(id) ON DELETE CASCADE;

--
-- Name: fahrzeug_dokumente fahrzeug_dokumente_frist_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fahrzeug_dokumente
    ADD CONSTRAINT fahrzeug_dokumente_frist_id_fkey FOREIGN KEY (frist_id) REFERENCES public.fahrzeug_fristen(id) ON DELETE CASCADE;

--
-- Name: fahrzeug_fristen fahrzeug_fristen_fahrzeug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fahrzeug_fristen
    ADD CONSTRAINT fahrzeug_fristen_fahrzeug_id_fkey FOREIGN KEY (fahrzeug_id) REFERENCES public.fahrzeuge(id) ON DELETE CASCADE;

--
-- Name: freie_angebote freie_angebote_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.freie_angebote
    ADD CONSTRAINT freie_angebote_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: freie_angebote freie_angebote_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.freie_angebote
    ADD CONSTRAINT freie_angebote_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: fremd_angebote fremd_angebote_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fremd_angebote
    ADD CONSTRAINT fremd_angebote_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: geruest_abschnitt_ereignisse geruest_abschnitt_ereignisse_abschnitt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geruest_abschnitt_ereignisse
    ADD CONSTRAINT geruest_abschnitt_ereignisse_abschnitt_id_fkey FOREIGN KEY (abschnitt_id) REFERENCES public.geruest_abschnitte(id) ON DELETE CASCADE;

--
-- Name: geruest_abschnitt_ereignisse geruest_abschnitt_ereignisse_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geruest_abschnitt_ereignisse
    ADD CONSTRAINT geruest_abschnitt_ereignisse_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: geruest_abschnitte geruest_abschnitte_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geruest_abschnitte
    ADD CONSTRAINT geruest_abschnitte_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: geruestsysteme geruestsysteme_hersteller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geruestsysteme
    ADD CONSTRAINT geruestsysteme_hersteller_id_fkey FOREIGN KEY (hersteller_id) REFERENCES public.hersteller(id);

--
-- Name: gewicht_messungen gewicht_messungen_inventory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gewicht_messungen
    ADD CONSTRAINT gewicht_messungen_inventory_id_fkey FOREIGN KEY (inventory_id) REFERENCES public.inventory(id);

--
-- Name: gewicht_messungen gewicht_messungen_material_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gewicht_messungen
    ADD CONSTRAINT gewicht_messungen_material_id_fkey FOREIGN KEY (material_id) REFERENCES public.katalog_artikel(id);

--
-- Name: gewicht_messungen gewicht_messungen_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gewicht_messungen
    ADD CONSTRAINT gewicht_messungen_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);

--
-- Name: gps_tracking gps_tracking_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gps_tracking
    ADD CONSTRAINT gps_tracking_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(id) ON DELETE SET NULL;

--
-- Name: gps_tracking gps_tracking_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gps_tracking
    ADD CONSTRAINT gps_tracking_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE;

--
-- Name: import_laeufe import_laeufe_hersteller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_laeufe
    ADD CONSTRAINT import_laeufe_hersteller_id_fkey FOREIGN KEY (hersteller_id) REFERENCES public.hersteller(id);

--
-- Name: import_zeilen import_zeilen_import_lauf_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_zeilen
    ADD CONSTRAINT import_zeilen_import_lauf_id_fkey FOREIGN KEY (import_lauf_id) REFERENCES public.import_laeufe(id);

--
-- Name: import_zeilen import_zeilen_katalog_artikel_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_zeilen
    ADD CONSTRAINT import_zeilen_katalog_artikel_id_fkey FOREIGN KEY (katalog_artikel_id) REFERENCES public.katalog_artikel(id);

--
-- Name: inventory inventory_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

--
-- Name: inventory inventory_katalog_artikel_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_katalog_artikel_id_fkey FOREIGN KEY (katalog_artikel_id) REFERENCES public.katalog_artikel(id);

--
-- Name: inventory_transactions inventory_transactions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_transactions
    ADD CONSTRAINT inventory_transactions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

--
-- Name: inventory_transactions inventory_transactions_inventory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_transactions
    ADD CONSTRAINT inventory_transactions_inventory_id_fkey FOREIGN KEY (inventory_id) REFERENCES public.inventory(id);

--
-- Name: inventory_transactions inventory_transactions_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_transactions
    ADD CONSTRAINT inventory_transactions_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);

--
-- Name: inventory inventory_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);

--
-- Name: invoice_archive invoice_archive_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_archive
    ADD CONSTRAINT invoice_archive_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE RESTRICT;

--
-- Name: invoice_attachments invoice_attachments_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_attachments
    ADD CONSTRAINT invoice_attachments_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;

--
-- Name: invoice_dispatches invoice_dispatches_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_dispatches
    ADD CONSTRAINT invoice_dispatches_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: invoice_dispatches invoice_dispatches_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_dispatches
    ADD CONSTRAINT invoice_dispatches_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;

--
-- Name: invoice_dispatches invoice_dispatches_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_dispatches
    ADD CONSTRAINT invoice_dispatches_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: invoice_drafts invoice_drafts_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_drafts
    ADD CONSTRAINT invoice_drafts_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: invoice_drafts invoice_drafts_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_drafts
    ADD CONSTRAINT invoice_drafts_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: invoice_freigabe_override invoice_freigabe_override_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_freigabe_override
    ADD CONSTRAINT invoice_freigabe_override_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;

--
-- Name: invoice_freigabe_override invoice_freigabe_override_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_freigabe_override
    ADD CONSTRAINT invoice_freigabe_override_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: invoice_payments invoice_payments_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_payments
    ADD CONSTRAINT invoice_payments_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;

--
-- Name: invoice_pruef_links invoice_pruef_links_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_pruef_links
    ADD CONSTRAINT invoice_pruef_links_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;

--
-- Name: invoice_pruefungen invoice_pruefungen_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_pruefungen
    ADD CONSTRAINT invoice_pruefungen_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;

--
-- Name: invoice_pruefungen invoice_pruefungen_link_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_pruefungen
    ADD CONSTRAINT invoice_pruefungen_link_id_fkey FOREIGN KEY (link_id) REFERENCES public.invoice_pruef_links(id) ON DELETE SET NULL;

--
-- Name: invoices invoices_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: invoices invoices_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);

--
-- Name: kalender_teilnehmer kalender_teilnehmer_termin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kalender_teilnehmer
    ADD CONSTRAINT kalender_teilnehmer_termin_id_fkey FOREIGN KEY (termin_id) REFERENCES public.kalender_termine(id) ON DELETE CASCADE;

--
-- Name: kalender_termine kalender_termine_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kalender_termine
    ADD CONSTRAINT kalender_termine_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: katalog_artikel katalog_artikel_dokument_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_artikel
    ADD CONSTRAINT katalog_artikel_dokument_id_fkey FOREIGN KEY (dokument_id) REFERENCES public.katalog_dokumente(id);

--
-- Name: katalog_artikel katalog_artikel_hersteller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_artikel
    ADD CONSTRAINT katalog_artikel_hersteller_id_fkey FOREIGN KEY (hersteller_id) REFERENCES public.hersteller(id);

--
-- Name: katalog_artikel_historie katalog_artikel_historie_artikel_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_artikel_historie
    ADD CONSTRAINT katalog_artikel_historie_artikel_id_fkey FOREIGN KEY (artikel_id) REFERENCES public.katalog_artikel(id) ON DELETE RESTRICT;

--
-- Name: katalog_artikel katalog_artikel_import_lauf_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_artikel
    ADD CONSTRAINT katalog_artikel_import_lauf_id_fkey FOREIGN KEY (import_lauf_id) REFERENCES public.import_laeufe(id);

--
-- Name: katalog_artikel katalog_artikel_kategorie_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_artikel
    ADD CONSTRAINT katalog_artikel_kategorie_id_fkey FOREIGN KEY (kategorie_id) REFERENCES public.material_kategorien(id);

--
-- Name: katalog_artikel katalog_artikel_system_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_artikel
    ADD CONSTRAINT katalog_artikel_system_id_fkey FOREIGN KEY (system_id) REFERENCES public.geruestsysteme(id);

--
-- Name: katalog_dokumente katalog_dokumente_hersteller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_dokumente
    ADD CONSTRAINT katalog_dokumente_hersteller_id_fkey FOREIGN KEY (hersteller_id) REFERENCES public.hersteller(id);

--
-- Name: katalog_dokumente katalog_dokumente_system_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.katalog_dokumente
    ADD CONSTRAINT katalog_dokumente_system_id_fkey FOREIGN KEY (system_id) REFERENCES public.geruestsysteme(id);

--
-- Name: kolonnen kolonnen_bauleiter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kolonnen
    ADD CONSTRAINT kolonnen_bauleiter_id_fkey FOREIGN KEY (bauleiter_id) REFERENCES public.employees(id) ON DELETE SET NULL;

--
-- Name: kunden_notizen kunden_notizen_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kunden_notizen
    ADD CONSTRAINT kunden_notizen_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;

--
-- Name: kunden_notizen kunden_notizen_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kunden_notizen
    ADD CONSTRAINT kunden_notizen_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: kunden_unterlagen kunden_unterlagen_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kunden_unterlagen
    ADD CONSTRAINT kunden_unterlagen_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;

--
-- Name: lagerorte lagerorte_fahrzeug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lagerorte
    ADD CONSTRAINT lagerorte_fahrzeug_id_fkey FOREIGN KEY (fahrzeug_id) REFERENCES public.vehicles(id);

--
-- Name: lagerorte lagerorte_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lagerorte
    ADD CONSTRAINT lagerorte_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.lagerorte(id);

--
-- Name: lagerorte lagerorte_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lagerorte
    ADD CONSTRAINT lagerorte_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);

--
-- Name: lieferanten_bestellungen lieferanten_bestellungen_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lieferanten_bestellungen
    ADD CONSTRAINT lieferanten_bestellungen_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: material_abschnitte material_abschnitte_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_abschnitte
    ADD CONSTRAINT material_abschnitte_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: material_kategorien material_kategorien_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_kategorien
    ADD CONSTRAINT material_kategorien_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.material_kategorien(id);

--
-- Name: material_rental_abrechnungen material_rental_abrechnungen_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_rental_abrechnungen
    ADD CONSTRAINT material_rental_abrechnungen_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id);

--
-- Name: material_rental_abrechnungen material_rental_abrechnungen_rental_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_rental_abrechnungen
    ADD CONSTRAINT material_rental_abrechnungen_rental_id_fkey FOREIGN KEY (rental_id) REFERENCES public.material_rentals(id);

--
-- Name: material_rentals material_rentals_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_rentals
    ADD CONSTRAINT material_rentals_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

--
-- Name: material_rentals material_rentals_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_rentals
    ADD CONSTRAINT material_rentals_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id);

--
-- Name: material_rentals material_rentals_lagerort_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_rentals
    ADD CONSTRAINT material_rentals_lagerort_id_fkey FOREIGN KEY (lagerort_id) REFERENCES public.lagerorte(id);

--
-- Name: material_sales material_sales_beleg_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_sales
    ADD CONSTRAINT material_sales_beleg_id_fkey FOREIGN KEY (beleg_id) REFERENCES public.materialbelege(id);

--
-- Name: material_sales material_sales_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_sales
    ADD CONSTRAINT material_sales_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

--
-- Name: material_sales material_sales_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_sales
    ADD CONSTRAINT material_sales_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id);

--
-- Name: material_sales material_sales_lagerort_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_sales
    ADD CONSTRAINT material_sales_lagerort_id_fkey FOREIGN KEY (lagerort_id) REFERENCES public.lagerorte(id);

--
-- Name: materialbeleg_positionen materialbeleg_positionen_beleg_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbeleg_positionen
    ADD CONSTRAINT materialbeleg_positionen_beleg_id_fkey FOREIGN KEY (beleg_id) REFERENCES public.materialbelege(id);

--
-- Name: materialbeleg_positionen materialbeleg_positionen_inventory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbeleg_positionen
    ADD CONSTRAINT materialbeleg_positionen_inventory_id_fkey FOREIGN KEY (inventory_id) REFERENCES public.inventory(id);

--
-- Name: materialbeleg_positionen materialbeleg_positionen_nach_lagerort_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbeleg_positionen
    ADD CONSTRAINT materialbeleg_positionen_nach_lagerort_fkey FOREIGN KEY (nach_lagerort) REFERENCES public.lagerorte(id);

--
-- Name: materialbeleg_positionen materialbeleg_positionen_von_lagerort_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbeleg_positionen
    ADD CONSTRAINT materialbeleg_positionen_von_lagerort_fkey FOREIGN KEY (von_lagerort) REFERENCES public.lagerorte(id);

--
-- Name: materialbelege materialbelege_bewegungsart_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbelege
    ADD CONSTRAINT materialbelege_bewegungsart_fkey FOREIGN KEY (bewegungsart) REFERENCES public.bewegungsarten(code);

--
-- Name: materialbelege materialbelege_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbelege
    ADD CONSTRAINT materialbelege_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id);

--
-- Name: materialbelege materialbelege_storno_von_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materialbelege
    ADD CONSTRAINT materialbelege_storno_von_fkey FOREIGN KEY (storno_von) REFERENCES public.materialbelege(id);

--
-- Name: payroll_documents payroll_documents_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_documents
    ADD CONSTRAINT payroll_documents_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: payroll_documents payroll_documents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_documents
    ADD CONSTRAINT payroll_documents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id);

--
-- Name: personalfragebogen personalfragebogen_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personalfragebogen
    ADD CONSTRAINT personalfragebogen_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: pfaendung_monate pfaendung_monate_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pfaendung_monate
    ADD CONSTRAINT pfaendung_monate_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

--
-- Name: project_access_tokens project_access_tokens_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_access_tokens
    ADD CONSTRAINT project_access_tokens_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_assignments project_assignments_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_assignments
    ADD CONSTRAINT project_assignments_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: project_assignments project_assignments_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_assignments
    ADD CONSTRAINT project_assignments_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_events project_events_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_events
    ADD CONSTRAINT project_events_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

--
-- Name: project_events project_events_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_events
    ADD CONSTRAINT project_events_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_events project_events_tour_stop_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_events
    ADD CONSTRAINT project_events_tour_stop_id_fkey FOREIGN KEY (tour_stop_id) REFERENCES public.tour_stops(id) ON DELETE SET NULL;

--
-- Name: project_freimeldungen project_freimeldungen_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_freimeldungen
    ADD CONSTRAINT project_freimeldungen_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_genehmigungen project_genehmigungen_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_genehmigungen
    ADD CONSTRAINT project_genehmigungen_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_mappe_links project_mappe_links_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_mappe_links
    ADD CONSTRAINT project_mappe_links_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_mappe_reiter project_mappe_reiter_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_mappe_reiter
    ADD CONSTRAINT project_mappe_reiter_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_media project_media_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_media
    ADD CONSTRAINT project_media_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES auth.users(id);

--
-- Name: project_meldungen project_meldungen_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_meldungen
    ADD CONSTRAINT project_meldungen_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_stand_links project_stand_links_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_stand_links
    ADD CONSTRAINT project_stand_links_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_statiker project_statiker_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_statiker
    ADD CONSTRAINT project_statiker_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_statiker project_statiker_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_statiker
    ADD CONSTRAINT project_statiker_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

--
-- Name: project_versions project_versions_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_versions
    ADD CONSTRAINT project_versions_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: project_view_links project_view_links_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_view_links
    ADD CONSTRAINT project_view_links_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: projects projects_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: projekt_lv projekt_lv_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projekt_lv
    ADD CONSTRAINT projekt_lv_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: projekt_vermittler projekt_vermittler_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projekt_vermittler
    ADD CONSTRAINT projekt_vermittler_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: projekt_vermittler projekt_vermittler_vermittler_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projekt_vermittler
    ADD CONSTRAINT projekt_vermittler_vermittler_id_fkey FOREIGN KEY (vermittler_id) REFERENCES public.vermittler(id) ON DELETE RESTRICT;

--
-- Name: rwe_einsaetze rwe_einsaetze_projekt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_einsaetze
    ADD CONSTRAINT rwe_einsaetze_projekt_id_fkey FOREIGN KEY (projekt_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: rwe_einsatz_positionen rwe_einsatz_positionen_einsatz_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_einsatz_positionen
    ADD CONSTRAINT rwe_einsatz_positionen_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES public.rwe_einsaetze(id) ON DELETE CASCADE;

--
-- Name: rwe_regiezettel rwe_regiezettel_einsatz_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_regiezettel
    ADD CONSTRAINT rwe_regiezettel_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES public.rwe_einsaetze(id) ON DELETE CASCADE;

--
-- Name: rwe_termine rwe_termine_einsatz_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rwe_termine
    ADD CONSTRAINT rwe_termine_einsatz_id_fkey FOREIGN KEY (einsatz_id) REFERENCES public.rwe_einsaetze(id) ON DELETE SET NULL;

--
-- Name: site_stock site_stock_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_stock
    ADD CONSTRAINT site_stock_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

--
-- Name: site_stock site_stock_inventory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_stock
    ADD CONSTRAINT site_stock_inventory_id_fkey FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE CASCADE;

--
-- Name: site_stock site_stock_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_stock
    ADD CONSTRAINT site_stock_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: site_stock site_stock_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_stock
    ADD CONSTRAINT site_stock_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);

--
-- Name: spesen_tage spesen_tage_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spesen_tage
    ADD CONSTRAINT spesen_tage_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: statik_dokumente statik_dokumente_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statik_dokumente
    ADD CONSTRAINT statik_dokumente_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: statik_status statik_status_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statik_status
    ADD CONSTRAINT statik_status_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

--
-- Name: subcontractor_entries subcontractor_entries_subcontractor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcontractor_entries
    ADD CONSTRAINT subcontractor_entries_subcontractor_id_fkey FOREIGN KEY (subcontractor_id) REFERENCES public.subcontractors(id) ON DELETE CASCADE;

--
-- Name: taeglicher_einsatz taeglicher_einsatz_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taeglicher_einsatz
    ADD CONSTRAINT taeglicher_einsatz_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: taeglicher_einsatz taeglicher_einsatz_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taeglicher_einsatz
    ADD CONSTRAINT taeglicher_einsatz_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: telefon_anrufe telefon_anrufe_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.telefon_anrufe
    ADD CONSTRAINT telefon_anrufe_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

--
-- Name: telefon_anrufe telefon_anrufe_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.telefon_anrufe
    ADD CONSTRAINT telefon_anrufe_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: time_entries time_entries_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

--
-- Name: time_entries time_entries_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: tour_assignments tour_assignments_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_assignments
    ADD CONSTRAINT tour_assignments_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: tour_assignments tour_assignments_tour_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_assignments
    ADD CONSTRAINT tour_assignments_tour_id_fkey FOREIGN KEY (tour_id) REFERENCES public.tour_plans(id) ON DELETE CASCADE;

--
-- Name: tour_plans tour_plans_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_plans
    ADD CONSTRAINT tour_plans_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

--
-- Name: tour_plans tour_plans_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_plans
    ADD CONSTRAINT tour_plans_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: tour_plans tour_plans_transport_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_plans
    ADD CONSTRAINT tour_plans_transport_order_id_fkey FOREIGN KEY (transport_order_id) REFERENCES public.transport_orders(id) ON DELETE SET NULL;

--
-- Name: tour_plans tour_plans_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_plans
    ADD CONSTRAINT tour_plans_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);

--
-- Name: tour_stops tour_stops_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_stops
    ADD CONSTRAINT tour_stops_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: tour_stops tour_stops_tour_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_stops
    ADD CONSTRAINT tour_stops_tour_id_fkey FOREIGN KEY (tour_id) REFERENCES public.tours(id) ON DELETE CASCADE;

--
-- Name: tour_stops tour_stops_transport_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_stops
    ADD CONSTRAINT tour_stops_transport_order_id_fkey FOREIGN KEY (transport_order_id) REFERENCES public.transport_orders(id) ON DELETE SET NULL;

--
-- Name: tours tours_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tours
    ADD CONSTRAINT tours_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(id) ON DELETE SET NULL;

--
-- Name: tours tours_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tours
    ADD CONSTRAINT tours_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE SET NULL;

--
-- Name: transport_orders transport_orders_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_orders
    ADD CONSTRAINT transport_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

--
-- Name: transport_orders transport_orders_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_orders
    ADD CONSTRAINT transport_orders_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES auth.users(id);

--
-- Name: transport_orders transport_orders_from_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_orders
    ADD CONSTRAINT transport_orders_from_project_id_fkey FOREIGN KEY (from_project_id) REFERENCES public.projects(id);

--
-- Name: transport_orders transport_orders_inventory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_orders
    ADD CONSTRAINT transport_orders_inventory_id_fkey FOREIGN KEY (inventory_id) REFERENCES public.inventory(id);

--
-- Name: transport_orders transport_orders_to_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_orders
    ADD CONSTRAINT transport_orders_to_project_id_fkey FOREIGN KEY (to_project_id) REFERENCES public.projects(id);

--
-- Name: transport_orders transport_orders_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_orders
    ADD CONSTRAINT transport_orders_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);

--
-- Name: zahlungswarnung_log zahlungswarnung_log_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zahlungswarnung_log
    ADD CONSTRAINT zahlungswarnung_log_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;

--
-- Name: zeit_abschnitte zeit_abschnitte_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zeit_abschnitte
    ADD CONSTRAINT zeit_abschnitte_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: zeit_abschnitte zeit_abschnitte_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zeit_abschnitte
    ADD CONSTRAINT zeit_abschnitte_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: zeit_lauf zeit_lauf_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zeit_lauf
    ADD CONSTRAINT zeit_lauf_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

--
-- Name: zeit_lauf zeit_lauf_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zeit_lauf
    ADD CONSTRAINT zeit_lauf_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

--
-- Name: project_media Allow authenticated delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated delete" ON public.project_media FOR DELETE TO authenticated USING (true);

--
-- Name: project_media Allow authenticated insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated insert" ON public.project_media FOR INSERT TO authenticated WITH CHECK (true);

--
-- Name: project_media Allow authenticated read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated read" ON public.project_media FOR SELECT TO authenticated USING (true);

--
-- Name: project_media Allow authenticated update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated update" ON public.project_media FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

--
-- Name: projects Enable insert for authenticated users only; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable insert for authenticated users only" ON public.projects FOR INSERT TO authenticated WITH CHECK (true);

--
-- Name: projects Enable read access for all users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable read access for all users" ON public.projects FOR SELECT TO authenticated USING (true);

--
-- Name: profiles Users can read own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own profile" ON public.profiles FOR SELECT TO authenticated USING ((auth.uid() = id));

--
-- Name: abrechnung_historie; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abrechnung_historie ENABLE ROW LEVEL SECURITY;

--
-- Name: abrechnung_m2; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abrechnung_m2 ENABLE ROW LEVEL SECURITY;

--
-- Name: abrechnungsposten; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abrechnungsposten ENABLE ROW LEVEL SECURITY;

--
-- Name: absences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.absences ENABLE ROW LEVEL SECURITY;

--
-- Name: absences absences_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY absences_delete_admin ON public.absences FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));

--
-- Name: absences absences_insert_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY absences_insert_all ON public.absences FOR INSERT TO authenticated WITH CHECK (true);

--
-- Name: absences absences_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY absences_select_all ON public.absences FOR SELECT TO authenticated USING (true);

--
-- Name: absences absences_update_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY absences_update_admin_disponent ON public.absences FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: aenderungsprotokoll; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.aenderungsprotokoll ENABLE ROW LEVEL SECURITY;

--
-- Name: aenderungsprotokoll aenderungsprotokoll_admin_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aenderungsprotokoll_admin_lesen ON public.aenderungsprotokoll FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'admin'::text)))));

--
-- Name: anfrage_zugaenge; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.anfrage_zugaenge ENABLE ROW LEVEL SECURITY;

--
-- Name: anmeldeprotokoll; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.anmeldeprotokoll ENABLE ROW LEVEL SECURITY;

--
-- Name: anmeldeprotokoll anmeldeprotokoll_admin_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY anmeldeprotokoll_admin_lesen ON public.anmeldeprotokoll FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'admin'::text)))));

--
-- Name: tour_assignments assignments_delete_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY assignments_delete_admin_disponent ON public.tour_assignments FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: tour_assignments assignments_insert_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY assignments_insert_admin_disponent ON public.tour_assignments FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: tour_assignments assignments_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY assignments_select_all ON public.tour_assignments FOR SELECT TO authenticated USING (true);

--
-- Name: tour_assignments assignments_update_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY assignments_update_admin_disponent ON public.tour_assignments FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: aufgaben; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.aufgaben ENABLE ROW LEVEL SECURITY;

--
-- Name: ausschreibung_dateien; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ausschreibung_dateien ENABLE ROW LEVEL SECURITY;

--
-- Name: ausschreibungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ausschreibungen ENABLE ROW LEVEL SECURITY;

--
-- Name: bestand; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bestand ENABLE ROW LEVEL SECURITY;

--
-- Name: bestand bestand_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY bestand_lesen ON public.bestand FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: besuche; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.besuche ENABLE ROW LEVEL SECURITY;

--
-- Name: betriebsferien; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.betriebsferien ENABLE ROW LEVEL SECURITY;

--
-- Name: betriebskalender; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.betriebskalender ENABLE ROW LEVEL SECURITY;

--
-- Name: bewegungsarten; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bewegungsarten ENABLE ROW LEVEL SECURITY;

--
-- Name: bewegungsarten bewegungsarten_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY bewegungsarten_lesen ON public.bewegungsarten FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: buchhaltung_buchungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.buchhaltung_buchungen ENABLE ROW LEVEL SECURITY;

--
-- Name: buchhaltung_konten; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.buchhaltung_konten ENABLE ROW LEVEL SECURITY;

--
-- Name: cad_projekt_staende; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cad_projekt_staende ENABLE ROW LEVEL SECURITY;

--
-- Name: cad_projekt_verknuepfung_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cad_projekt_verknuepfung_log ENABLE ROW LEVEL SECURITY;

--
-- Name: cad_projekte; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cad_projekte ENABLE ROW LEVEL SECURITY;

--
-- Name: cad_projektnummer_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cad_projektnummer_log ENABLE ROW LEVEL SECURITY;

--
-- Name: cad_projektnummer_verwendung; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cad_projektnummer_verwendung ENABLE ROW LEVEL SECURITY;

--
-- Name: cockpit_zugriff; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cockpit_zugriff ENABLE ROW LEVEL SECURITY;

--
-- Name: company_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: customer_contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customer_contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: customer_emails; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customer_emails ENABLE ROW LEVEL SECURITY;

--
-- Name: customers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

--
-- Name: datenblaetter; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.datenblaetter ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_note_counters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.delivery_note_counters ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.delivery_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: demo_ip_sperre; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.demo_ip_sperre ENABLE ROW LEVEL SECURITY;

--
-- Name: dispo_aenderungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dispo_aenderungen ENABLE ROW LEVEL SECURITY;

--
-- Name: dispo_aufgaben; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dispo_aufgaben ENABLE ROW LEVEL SECURITY;

--
-- Name: dispo_ausnahmen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dispo_ausnahmen ENABLE ROW LEVEL SECURITY;

--
-- Name: dispo_einsaetze; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dispo_einsaetze ENABLE ROW LEVEL SECURITY;

--
-- Name: dispo_einsatz_ressourcen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dispo_einsatz_ressourcen ENABLE ROW LEVEL SECURITY;

--
-- Name: dispo_materialbewegungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dispo_materialbewegungen ENABLE ROW LEVEL SECURITY;

--
-- Name: dispo_sperren; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dispo_sperren ENABLE ROW LEVEL SECURITY;

--
-- Name: dokument_vorlagen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dokument_vorlagen ENABLE ROW LEVEL SECURITY;

--
-- Name: drivers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;

--
-- Name: drivers drivers_select_authenticated; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY drivers_select_authenticated ON public.drivers FOR SELECT TO authenticated USING (true);

--
-- Name: eingangsrechnungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.eingangsrechnungen ENABLE ROW LEVEL SECURITY;

--
-- Name: email_accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: email_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_log ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_akte_info; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_akte_info ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_darlehen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_darlehen ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_darlehen_ereignisse; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_darlehen_ereignisse ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_erstellte_dokumente; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_erstellte_dokumente ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_fahrtgeld; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_fahrtgeld ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_konditionen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_konditionen ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_personal; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_personal ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_pfaendungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_pfaendungen ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_sachbezuege; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_sachbezuege ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_skills; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_skills ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_sonderzahlungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_sonderzahlungen ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_urlaubsanspruch; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_urlaubsanspruch ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_urlaubsuebertrag; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_urlaubsuebertrag ENABLE ROW LEVEL SECURITY;

--
-- Name: employee_wages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employee_wages ENABLE ROW LEVEL SECURITY;

--
-- Name: employees; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

--
-- Name: employees employees_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY employees_delete_admin ON public.employees FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));

--
-- Name: employees employees_insert_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY employees_insert_admin_disponent ON public.employees FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: employees employees_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY employees_select_all ON public.employees FOR SELECT TO authenticated USING (true);

--
-- Name: employees employees_update_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY employees_update_admin_disponent ON public.employees FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: externe_anfragen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.externe_anfragen ENABLE ROW LEVEL SECURITY;

--
-- Name: externe_anfragen_dateien; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.externe_anfragen_dateien ENABLE ROW LEVEL SECURITY;

--
-- Name: externe_anfragen_protokoll; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.externe_anfragen_protokoll ENABLE ROW LEVEL SECURITY;

--
-- Name: fahrzeug_dokumente; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fahrzeug_dokumente ENABLE ROW LEVEL SECURITY;

--
-- Name: fahrzeug_fristen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fahrzeug_fristen ENABLE ROW LEVEL SECURITY;

--
-- Name: fahrzeuge; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fahrzeuge ENABLE ROW LEVEL SECURITY;

--
-- Name: faktura_idempotenz; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.faktura_idempotenz ENABLE ROW LEVEL SECURITY;

--
-- Name: faktura_migration_protokoll; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.faktura_migration_protokoll ENABLE ROW LEVEL SECURITY;

--
-- Name: firmen_dokumente; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.firmen_dokumente ENABLE ROW LEVEL SECURITY;

--
-- Name: freie_angebote; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.freie_angebote ENABLE ROW LEVEL SECURITY;

--
-- Name: fremd_angebote; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fremd_angebote ENABLE ROW LEVEL SECURITY;

--
-- Name: geruest_abschnitt_ereignisse; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.geruest_abschnitt_ereignisse ENABLE ROW LEVEL SECURITY;

--
-- Name: geruest_abschnitte; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.geruest_abschnitte ENABLE ROW LEVEL SECURITY;

--
-- Name: geruestsysteme; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.geruestsysteme ENABLE ROW LEVEL SECURITY;

--
-- Name: geruestsysteme geruestsysteme_aendern; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY geruestsysteme_aendern ON public.geruestsysteme FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: geruestsysteme geruestsysteme_anlegen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY geruestsysteme_anlegen ON public.geruestsysteme FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: geruestsysteme geruestsysteme_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY geruestsysteme_lesen ON public.geruestsysteme FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: gewicht_messungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.gewicht_messungen ENABLE ROW LEVEL SECURITY;

--
-- Name: gewicht_messungen gewicht_messungen_anlegen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY gewicht_messungen_anlegen ON public.gewicht_messungen FOR INSERT WITH CHECK (((freigegeben_fuer_berechnung = false) AND (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text])))))));

--
-- Name: gewicht_messungen gewicht_messungen_freigeben; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY gewicht_messungen_freigeben ON public.gewicht_messungen FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));

--
-- Name: gewicht_messungen gewicht_messungen_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY gewicht_messungen_lesen ON public.gewicht_messungen FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: gps_tracking; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.gps_tracking ENABLE ROW LEVEL SECURITY;

--
-- Name: hersteller; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hersteller ENABLE ROW LEVEL SECURITY;

--
-- Name: hersteller hersteller_aendern; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY hersteller_aendern ON public.hersteller FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: hersteller hersteller_anlegen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY hersteller_anlegen ON public.hersteller FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: hersteller hersteller_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY hersteller_lesen ON public.hersteller FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: impact_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.impact_events ENABLE ROW LEVEL SECURITY;

--
-- Name: import_laeufe; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.import_laeufe ENABLE ROW LEVEL SECURITY;

--
-- Name: import_laeufe import_laeufe_anlegen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY import_laeufe_anlegen ON public.import_laeufe FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: import_laeufe import_laeufe_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY import_laeufe_lesen ON public.import_laeufe FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: import_protokolle; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.import_protokolle ENABLE ROW LEVEL SECURITY;

--
-- Name: import_zeilen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.import_zeilen ENABLE ROW LEVEL SECURITY;

--
-- Name: import_zeilen import_zeilen_anlegen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY import_zeilen_anlegen ON public.import_zeilen FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: import_zeilen import_zeilen_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY import_zeilen_lesen ON public.import_zeilen FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: inventory; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory inventory_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inventory_delete_admin ON public.inventory FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));

--
-- Name: inventory inventory_insert_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inventory_insert_admin_disponent ON public.inventory FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: inventory inventory_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inventory_select_all ON public.inventory FOR SELECT TO authenticated USING (true);

--
-- Name: inventory_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory inventory_update_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inventory_update_admin_disponent ON public.inventory FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: invoice_archive; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_archive ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_attachments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_attachments ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_counters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_dispatches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_dispatches ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_drafts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_drafts ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_freigabe_override; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_freigabe_override ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_payments ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_pruef_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_pruef_links ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_pruefungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_pruefungen ENABLE ROW LEVEL SECURITY;

--
-- Name: invoices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

--
-- Name: kalender_teilnehmer; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kalender_teilnehmer ENABLE ROW LEVEL SECURITY;

--
-- Name: kalender_termine; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kalender_termine ENABLE ROW LEVEL SECURITY;

--
-- Name: katalog_artikel; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.katalog_artikel ENABLE ROW LEVEL SECURITY;

--
-- Name: katalog_artikel katalog_artikel_aendern; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY katalog_artikel_aendern ON public.katalog_artikel FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: katalog_artikel katalog_artikel_anlegen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY katalog_artikel_anlegen ON public.katalog_artikel FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: katalog_artikel_historie; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.katalog_artikel_historie ENABLE ROW LEVEL SECURITY;

--
-- Name: katalog_artikel_historie katalog_artikel_historie_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY katalog_artikel_historie_lesen ON public.katalog_artikel_historie FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: katalog_artikel katalog_artikel_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY katalog_artikel_lesen ON public.katalog_artikel FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: katalog_dokumente; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.katalog_dokumente ENABLE ROW LEVEL SECURITY;

--
-- Name: katalog_dokumente katalog_dokumente_aendern; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY katalog_dokumente_aendern ON public.katalog_dokumente FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: katalog_dokumente katalog_dokumente_anlegen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY katalog_dokumente_anlegen ON public.katalog_dokumente FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: katalog_dokumente katalog_dokumente_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY katalog_dokumente_lesen ON public.katalog_dokumente FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: ki_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ki_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: kolonnen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kolonnen ENABLE ROW LEVEL SECURITY;

--
-- Name: kunden_notizen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kunden_notizen ENABLE ROW LEVEL SECURITY;

--
-- Name: kunden_unterlagen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kunden_unterlagen ENABLE ROW LEVEL SECURITY;

--
-- Name: lagerorte; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.lagerorte ENABLE ROW LEVEL SECURITY;

--
-- Name: lagerorte lagerorte_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lagerorte_lesen ON public.lagerorte FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: lead_termine; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.lead_termine ENABLE ROW LEVEL SECURITY;

--
-- Name: leistungskatalog; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.leistungskatalog ENABLE ROW LEVEL SECURITY;

--
-- Name: lieferanten_bestellungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.lieferanten_bestellungen ENABLE ROW LEVEL SECURITY;

--
-- Name: lohn_saetze; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.lohn_saetze ENABLE ROW LEVEL SECURITY;

--
-- Name: material_abschnitte; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.material_abschnitte ENABLE ROW LEVEL SECURITY;

--
-- Name: material_kategorien; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.material_kategorien ENABLE ROW LEVEL SECURITY;

--
-- Name: material_kategorien material_kategorien_aendern; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY material_kategorien_aendern ON public.material_kategorien FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: material_kategorien material_kategorien_anlegen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY material_kategorien_anlegen ON public.material_kategorien FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: material_kategorien material_kategorien_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY material_kategorien_lesen ON public.material_kategorien FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: material_rental_abrechnungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.material_rental_abrechnungen ENABLE ROW LEVEL SECURITY;

--
-- Name: material_rentals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.material_rentals ENABLE ROW LEVEL SECURITY;

--
-- Name: material_sales; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.material_sales ENABLE ROW LEVEL SECURITY;

--
-- Name: materialbeleg_positionen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.materialbeleg_positionen ENABLE ROW LEVEL SECURITY;

--
-- Name: materialbeleg_positionen materialbeleg_positionen_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY materialbeleg_positionen_lesen ON public.materialbeleg_positionen FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: materialbelege; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.materialbelege ENABLE ROW LEVEL SECURITY;

--
-- Name: materialbelege materialbelege_lesen; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY materialbelege_lesen ON public.materialbelege FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text, 'bauleiter'::text, 'lager'::text]))))));

--
-- Name: miet_preisliste; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.miet_preisliste ENABLE ROW LEVEL SECURITY;

--
-- Name: abrechnung_historie no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.abrechnung_historie AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: abrechnung_m2 no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.abrechnung_m2 AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: abrechnungsposten no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.abrechnungsposten AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: absences no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.absences AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: aenderungsprotokoll no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.aenderungsprotokoll AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: anfrage_zugaenge no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.anfrage_zugaenge AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: anmeldeprotokoll no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.anmeldeprotokoll AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: aufgaben no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.aufgaben AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: ausschreibung_dateien no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.ausschreibung_dateien AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: ausschreibungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.ausschreibungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: bestand no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.bestand AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: besuche no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.besuche AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: betriebsferien no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.betriebsferien AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: betriebskalender no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.betriebskalender AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: bewegungsarten no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.bewegungsarten AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: buchhaltung_buchungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.buchhaltung_buchungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: buchhaltung_konten no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.buchhaltung_konten AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: cad_projekt_staende no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.cad_projekt_staende AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: cad_projekt_verknuepfung_log no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.cad_projekt_verknuepfung_log AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: cad_projekte no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.cad_projekte AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: cad_projektnummer_log no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.cad_projektnummer_log AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: cad_projektnummer_verwendung no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.cad_projektnummer_verwendung AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: cockpit_zugriff no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.cockpit_zugriff AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: company_settings no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.company_settings AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: customer_contacts no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.customer_contacts AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: customer_emails no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.customer_emails AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: customers no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.customers AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: datenblaetter no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.datenblaetter AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: delivery_note_counters no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.delivery_note_counters AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: delivery_notes no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.delivery_notes AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: demo_ip_sperre no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.demo_ip_sperre AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: dispo_aenderungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.dispo_aenderungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: dispo_aufgaben no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.dispo_aufgaben AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: dispo_ausnahmen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.dispo_ausnahmen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: dispo_einsaetze no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.dispo_einsaetze AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: dispo_einsatz_ressourcen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.dispo_einsatz_ressourcen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: dispo_materialbewegungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.dispo_materialbewegungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: dispo_sperren no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.dispo_sperren AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: dokument_vorlagen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.dokument_vorlagen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: drivers no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.drivers AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: eingangsrechnungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.eingangsrechnungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: email_accounts no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.email_accounts AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: email_log no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.email_log AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_akte_info no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_akte_info AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_darlehen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_darlehen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_darlehen_ereignisse no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_darlehen_ereignisse AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_documents no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_documents AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_erstellte_dokumente no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_erstellte_dokumente AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_fahrtgeld no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_fahrtgeld AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_konditionen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_konditionen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_notes no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_notes AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_personal no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_personal AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_pfaendungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_pfaendungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_sachbezuege no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_sachbezuege AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_skills no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_skills AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_sonderzahlungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_sonderzahlungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_urlaubsanspruch no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_urlaubsanspruch AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_urlaubsuebertrag no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_urlaubsuebertrag AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employee_wages no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employee_wages AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: employees no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.employees AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: externe_anfragen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.externe_anfragen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: externe_anfragen_dateien no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.externe_anfragen_dateien AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: externe_anfragen_protokoll no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.externe_anfragen_protokoll AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: fahrzeug_dokumente no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.fahrzeug_dokumente AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: fahrzeug_fristen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.fahrzeug_fristen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: fahrzeuge no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.fahrzeuge AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: faktura_idempotenz no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.faktura_idempotenz AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: faktura_migration_protokoll no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.faktura_migration_protokoll AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: firmen_dokumente no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.firmen_dokumente AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: freie_angebote no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.freie_angebote AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: fremd_angebote no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.fremd_angebote AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: geruest_abschnitt_ereignisse no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.geruest_abschnitt_ereignisse AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: geruest_abschnitte no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.geruest_abschnitte AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: geruestsysteme no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.geruestsysteme AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: gewicht_messungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.gewicht_messungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: gps_tracking no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.gps_tracking AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: hersteller no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.hersteller AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: impact_events no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.impact_events AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: import_laeufe no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.import_laeufe AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: import_protokolle no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.import_protokolle AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: import_zeilen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.import_zeilen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: inventory no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.inventory AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: inventory_transactions no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.inventory_transactions AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_archive no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_archive AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_attachments no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_attachments AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_counters no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_counters AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_dispatches no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_dispatches AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_drafts no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_drafts AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_freigabe_override no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_freigabe_override AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_payments no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_payments AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_pruef_links no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_pruef_links AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoice_pruefungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoice_pruefungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: invoices no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.invoices AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: kalender_teilnehmer no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.kalender_teilnehmer AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: kalender_termine no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.kalender_termine AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: katalog_artikel no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.katalog_artikel AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: katalog_artikel_historie no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.katalog_artikel_historie AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: katalog_dokumente no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.katalog_dokumente AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: ki_jobs no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.ki_jobs AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: kolonnen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.kolonnen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: kunden_notizen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.kunden_notizen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: kunden_unterlagen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.kunden_unterlagen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: lagerorte no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.lagerorte AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: lead_termine no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.lead_termine AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: leistungskatalog no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.leistungskatalog AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: lieferanten_bestellungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.lieferanten_bestellungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: lohn_saetze no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.lohn_saetze AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: material_abschnitte no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.material_abschnitte AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: material_kategorien no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.material_kategorien AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: material_rental_abrechnungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.material_rental_abrechnungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: material_rentals no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.material_rentals AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: material_sales no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.material_sales AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: materialbeleg_positionen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.materialbeleg_positionen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: materialbelege no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.materialbelege AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: miet_preisliste no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.miet_preisliste AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: number_series no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.number_series AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: nwd_jobs no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.nwd_jobs AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: payroll_documents no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.payroll_documents AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: personal_erinnerungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.personal_erinnerungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: personalfragebogen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.personalfragebogen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: pfaendung_grenzen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.pfaendung_grenzen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: pfaendung_monate no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.pfaendung_monate AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: profiles no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.profiles AS RESTRICTIVE TO authenticated USING (((NOT public.is_statiker()) OR (id = auth.uid()))) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_access_tokens no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_access_tokens AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_assignments no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_assignments AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_events no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_events AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_freimeldungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_freimeldungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_genehmigungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_genehmigungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_mappe_links no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_mappe_links AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_mappe_reiter no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_mappe_reiter AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_media no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_media AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_meldungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_meldungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_stand_links no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_stand_links AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_versions no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_versions AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: project_view_links no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.project_view_links AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: projects no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.projects AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: projekt_lv no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.projekt_lv AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: projekt_vermittler no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.projekt_vermittler AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: regieberichte no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.regieberichte AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: rwe_einsaetze no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.rwe_einsaetze AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: rwe_einsatz_positionen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.rwe_einsatz_positionen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: rwe_leistungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.rwe_leistungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: rwe_modul no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.rwe_modul AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: rwe_regiezettel no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.rwe_regiezettel AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: rwe_termin_pruefungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.rwe_termin_pruefungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: rwe_termine no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.rwe_termine AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: schema_migrationen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.schema_migrationen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: site_stock no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.site_stock AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: spesen_saetze no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.spesen_saetze AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: spesen_tage no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.spesen_tage AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: statik_dokumente no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.statik_dokumente AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: statik_status no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.statik_status AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: steuerberater_pakete no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.steuerberater_pakete AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: subcontractor_entries no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.subcontractor_entries AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: subcontractors no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.subcontractors AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: taeglicher_einsatz no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.taeglicher_einsatz AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: telefon_anrufe no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.telefon_anrufe AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: telefon_einstellungen no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.telefon_einstellungen AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: textbausteine no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.textbausteine AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: time_entries no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.time_entries AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: tour_assignments no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.tour_assignments AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: tour_plans no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.tour_plans AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: tour_stops no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.tour_stops AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: tours no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.tours AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: transport_orders no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.transport_orders AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: vehicles no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.vehicles AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: vermittler no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.vermittler AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: zahlungswarnung_log no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.zahlungswarnung_log AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: zeit_abschnitte no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.zeit_abschnitte AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: zeit_lauf no_statiker; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY no_statiker ON public.zeit_lauf AS RESTRICTIVE TO authenticated USING ((NOT public.is_statiker())) WITH CHECK ((NOT public.is_statiker()));

--
-- Name: number_series; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.number_series ENABLE ROW LEVEL SECURITY;

--
-- Name: nwd_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.nwd_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: payroll_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payroll_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: personal_erinnerungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.personal_erinnerungen ENABLE ROW LEVEL SECURITY;

--
-- Name: personalfragebogen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.personalfragebogen ENABLE ROW LEVEL SECURITY;

--
-- Name: pfaendung_grenzen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pfaendung_grenzen ENABLE ROW LEVEL SECURITY;

--
-- Name: pfaendung_monate; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pfaendung_monate ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles profiles_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_delete_admin ON public.profiles FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles profiles_1
  WHERE ((profiles_1.id = auth.uid()) AND (profiles_1.role = 'admin'::text)))));

--
-- Name: profiles profiles_select_authenticated; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_select_authenticated ON public.profiles FOR SELECT TO authenticated USING (true);

--
-- Name: profiles profiles_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE TO authenticated USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));

--
-- Name: project_access_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_access_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: project_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: project_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_events ENABLE ROW LEVEL SECURITY;

--
-- Name: project_freimeldungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_freimeldungen ENABLE ROW LEVEL SECURITY;

--
-- Name: project_genehmigungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_genehmigungen ENABLE ROW LEVEL SECURITY;

--
-- Name: project_mappe_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_mappe_links ENABLE ROW LEVEL SECURITY;

--
-- Name: project_mappe_reiter; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_mappe_reiter ENABLE ROW LEVEL SECURITY;

--
-- Name: project_media; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_media ENABLE ROW LEVEL SECURITY;

--
-- Name: project_media project_media_table_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_media_table_delete ON public.project_media FOR DELETE TO authenticated USING (true);

--
-- Name: project_media project_media_table_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_media_table_insert ON public.project_media FOR INSERT TO authenticated WITH CHECK (true);

--
-- Name: project_media project_media_table_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_media_table_select ON public.project_media FOR SELECT TO authenticated USING (true);

--
-- Name: project_media project_media_table_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_media_table_update ON public.project_media FOR UPDATE TO authenticated USING (true);

--
-- Name: project_meldungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_meldungen ENABLE ROW LEVEL SECURITY;

--
-- Name: project_stand_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_stand_links ENABLE ROW LEVEL SECURITY;

--
-- Name: project_statiker; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_statiker ENABLE ROW LEVEL SECURITY;

--
-- Name: project_versions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_versions ENABLE ROW LEVEL SECURITY;

--
-- Name: project_view_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_view_links ENABLE ROW LEVEL SECURITY;

--
-- Name: projects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

--
-- Name: projekt_lv; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.projekt_lv ENABLE ROW LEVEL SECURITY;

--
-- Name: projekt_vermittler; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.projekt_vermittler ENABLE ROW LEVEL SECURITY;

--
-- Name: regieberichte; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.regieberichte ENABLE ROW LEVEL SECURITY;

--
-- Name: rwe_einsaetze; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rwe_einsaetze ENABLE ROW LEVEL SECURITY;

--
-- Name: rwe_einsatz_positionen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rwe_einsatz_positionen ENABLE ROW LEVEL SECURITY;

--
-- Name: rwe_leistungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rwe_leistungen ENABLE ROW LEVEL SECURITY;

--
-- Name: rwe_modul; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rwe_modul ENABLE ROW LEVEL SECURITY;

--
-- Name: rwe_regiezettel; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rwe_regiezettel ENABLE ROW LEVEL SECURITY;

--
-- Name: rwe_termin_pruefungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rwe_termin_pruefungen ENABLE ROW LEVEL SECURITY;

--
-- Name: rwe_termine; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rwe_termine ENABLE ROW LEVEL SECURITY;

--
-- Name: schema_migrationen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.schema_migrationen ENABLE ROW LEVEL SECURITY;

--
-- Name: site_stock; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.site_stock ENABLE ROW LEVEL SECURITY;

--
-- Name: site_stock site_stock_insert_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY site_stock_insert_admin_disponent ON public.site_stock FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: site_stock site_stock_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY site_stock_select_all ON public.site_stock FOR SELECT TO authenticated USING (true);

--
-- Name: site_stock site_stock_update_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY site_stock_update_all ON public.site_stock FOR UPDATE TO authenticated USING (true);

--
-- Name: employee_skills skills_delete_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY skills_delete_admin_disponent ON public.employee_skills FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: employee_skills skills_insert_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY skills_insert_admin_disponent ON public.employee_skills FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: employee_skills skills_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY skills_select_all ON public.employee_skills FOR SELECT TO authenticated USING (true);

--
-- Name: employee_skills skills_update_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY skills_update_admin_disponent ON public.employee_skills FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: spesen_saetze; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.spesen_saetze ENABLE ROW LEVEL SECURITY;

--
-- Name: spesen_tage; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.spesen_tage ENABLE ROW LEVEL SECURITY;

--
-- Name: statik_dokumente; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.statik_dokumente ENABLE ROW LEVEL SECURITY;

--
-- Name: statik_status; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.statik_status ENABLE ROW LEVEL SECURITY;

--
-- Name: steuerberater_pakete; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.steuerberater_pakete ENABLE ROW LEVEL SECURITY;

--
-- Name: subcontractor_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subcontractor_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: subcontractors; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subcontractors ENABLE ROW LEVEL SECURITY;

--
-- Name: taeglicher_einsatz; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.taeglicher_einsatz ENABLE ROW LEVEL SECURITY;

--
-- Name: telefon_anrufe; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.telefon_anrufe ENABLE ROW LEVEL SECURITY;

--
-- Name: telefon_einstellungen; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.telefon_einstellungen ENABLE ROW LEVEL SECURITY;

--
-- Name: textbausteine; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.textbausteine ENABLE ROW LEVEL SECURITY;

--
-- Name: time_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: tour_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tour_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: tour_plans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tour_plans ENABLE ROW LEVEL SECURITY;

--
-- Name: tour_stops; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tour_stops ENABLE ROW LEVEL SECURITY;

--
-- Name: tours; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tours ENABLE ROW LEVEL SECURITY;

--
-- Name: tour_plans tours_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tours_delete_admin ON public.tour_plans FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));

--
-- Name: tour_plans tours_insert_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tours_insert_admin_disponent ON public.tour_plans FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: tour_plans tours_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tours_select_all ON public.tour_plans FOR SELECT TO authenticated USING (true);

--
-- Name: tour_plans tours_update_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tours_update_admin_disponent ON public.tour_plans FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: inventory_transactions transactions_insert_system; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transactions_insert_system ON public.inventory_transactions FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: inventory_transactions transactions_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transactions_select_all ON public.inventory_transactions FOR SELECT TO authenticated USING (true);

--
-- Name: transport_orders transport_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transport_delete_admin ON public.transport_orders FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));

--
-- Name: transport_orders transport_insert_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transport_insert_admin_disponent ON public.transport_orders FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: transport_orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.transport_orders ENABLE ROW LEVEL SECURITY;

--
-- Name: transport_orders transport_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transport_select_all ON public.transport_orders FOR SELECT TO authenticated USING (true);

--
-- Name: transport_orders transport_update_admin_disponent; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY transport_update_admin_disponent ON public.transport_orders FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'disponent'::text]))))));

--
-- Name: vehicles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;

--
-- Name: vermittler; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vermittler ENABLE ROW LEVEL SECURITY;

--
-- Name: zahlungswarnung_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zahlungswarnung_log ENABLE ROW LEVEL SECURITY;

--
-- Name: zeit_abschnitte; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zeit_abschnitte ENABLE ROW LEVEL SECURITY;

--
-- Name: zeit_lauf; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zeit_lauf ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

--
-- Name: objects Allow authenticated delete; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Allow authenticated delete" ON storage.objects FOR DELETE TO authenticated USING ((bucket_id = 'project-media'::text));

--
-- Name: objects Allow authenticated read; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Allow authenticated read" ON storage.objects FOR SELECT TO authenticated USING ((bucket_id = 'project-media'::text));

--
-- Name: objects Allow authenticated update; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Allow authenticated update" ON storage.objects FOR UPDATE TO authenticated USING ((bucket_id = 'project-media'::text));

--
-- Name: objects Allow authenticated upload; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Allow authenticated upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'project-media'::text));

--
-- Name: objects project_media_delete; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY project_media_delete ON storage.objects FOR DELETE TO authenticated USING ((bucket_id = 'project-media'::text));

--
-- Name: objects project_media_insert; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY project_media_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'project-media'::text));

--
-- Name: objects project_media_select; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY project_media_select ON storage.objects FOR SELECT TO authenticated USING ((bucket_id = 'project-media'::text));

--
-- Name: objects project_media_update; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY project_media_update ON storage.objects FOR UPDATE TO authenticated USING ((bucket_id = 'project-media'::text));

insert into storage.buckets (id, name, public)
values ('project-media', 'project-media', true)
on conflict (id) do update set public = true;

-- ============================================================
-- Nachträge nach dem Stand vom 28.12.2026 (phase-240, 241, 247, 248, 249, 250).
-- Phase 242 bis 246 stehen schon oben in den Tabellen. Alles mehrfach ausführbar.
-- Neue phase-N-Dateien, die das Grundschema betreffen, hier ergänzen (und node scripts/build-kunden-schema.mjs ausführen).
-- ============================================================

-- ---- phase-240-lv-preisgedaechtnis ----
-- Phase 240: Preisgedächtnis für Leistungsverzeichnisse (Ausschreibung). Rein additiv.
-- Wer ein Leistungsverzeichnis als fertig markiert, dessen Einheitspreise merkt sich die App je Positionsart (Einheit + Kurztext).
-- Im nächsten Verzeichnis mit demselben Wortlaut wird der Preis als Vorschlag angeboten. Zugriff nur über die API (Admin + Disposition).
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler) und in jeder Kunden-Instanz. Gefahrlos mehrfach ausführbar.
create table if not exists public.lv_preisgedaechtnis (
  schluessel text primary key,
  einheit text not null,
  bezeichnung text not null,
  preis numeric(12,2) not null check (preis > 0),
  aktualisiert timestamptz not null default now()
);
alter table public.lv_preisgedaechtnis enable row level security;
notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-240-lv-preisgedaechtnis', 'Preisgedächtnis für Leistungsverzeichnisse: Einheitspreise je Positionsart')
on conflict (name) do nothing;

-- ---- phase-241-telefon-regeln ----
-- Phase 241: Telefon – Gesprächsregeln (Begrüßung, Bürozeiten, Notfallnummer, Hinweise). Rein additiv.
-- Setzt phase-232-telefon.sql voraus. In jeder Instanz ausführen. Gefahrlos mehrfach ausführbar.
alter table public.telefon_einstellungen add column if not exists regeln jsonb;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-241-telefon-regeln', 'Telefon: Gesprächsregeln')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ---- phase-247-tickets ----
-- ============================================================
-- SCAFFOLD OS – Tickets & Störungen (Phase 247)
-- Reklamation, Schaden, Störung oder Anfrage zu Kunde/Baustelle: Status, Zuständiger, Verlauf.
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen (je Instanz).
-- Zugriff nur über den Server (Service-Rolle), daher RLS an und ohne Policies.
-- ============================================================

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_nr bigint generated by default as identity,
  titel text not null,
  beschreibung text,
  art text not null default 'sonstiges' check (art in ('stoerung','reklamation','schaden','anfrage','sonstiges')),
  prioritaet text not null default 'normal' check (prioritaet in ('niedrig','normal','hoch','dringend')),
  status text not null default 'offen' check (status in ('offen','in_bearbeitung','wartet','erledigt')),
  kunde_id uuid,
  bezug_label text,                        -- z. B. Baustelle oder Objekt als Freitext
  zugewiesen_an uuid,                      -- profiles.id
  faellig date,
  created_by uuid,
  created_at timestamptz not null default now(),
  erledigt_am timestamptz
);

create unique index if not exists idx_tickets_nr on public.tickets (ticket_nr);
create index if not exists idx_tickets_status on public.tickets (status);
create index if not exists idx_tickets_kunde on public.tickets (kunde_id);

create table if not exists public.ticket_verlauf (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  art text not null default 'kommentar' check (art in ('kommentar','status','zuweisung','angelegt','sonstiges')),
  text text not null,
  autor_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_ticket_verlauf_ticket on public.ticket_verlauf (ticket_id, created_at);

alter table public.tickets enable row level security;
alter table public.ticket_verlauf enable row level security;
insert into public.schema_migrationen (name, bemerkung)
values ('phase-247-tickets', 'Tickets & Störungen: Reklamation, Schaden, Störung, Anfrage mit Verlauf')
on conflict (name) do nothing;

-- ---- phase-248-newsletter ----
-- ============================================================
-- SCAFFOLD OS – Newsletter (Phase 248)
-- Einwilligung und Abmeldung je Kunde, Kampagnen, Versandprotokoll.
-- Rein additiv, mehrfach ausführbar. Einmalig im Supabase SQL-Editor ausführen (je Instanz).
-- Versand nur an Kunden mit vermerkter Einwilligung und ohne Abmeldung.
-- ============================================================

alter table public.customers add column if not exists newsletter_einwilligung_am date;
alter table public.customers add column if not exists newsletter_abgemeldet_am timestamptz;
-- zufälliger, nicht erratbarer Schlüssel für den Abmeldelink (je Kunde ein eigener Wert)
alter table public.customers add column if not exists newsletter_token uuid default gen_random_uuid();
update public.customers set newsletter_token = gen_random_uuid() where newsletter_token is null;
create unique index if not exists idx_customers_newsletter_token on public.customers (newsletter_token);

create table if not exists public.newsletter_kampagnen (
  id uuid primary key default gen_random_uuid(),
  betreff text not null,
  text text not null,
  geplant_an integer not null default 0,     -- Zahl der ausgewählten Empfänger beim Anlegen
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.newsletter_versand (
  id uuid primary key default gen_random_uuid(),
  kampagne_id uuid not null references public.newsletter_kampagnen(id) on delete cascade,
  customer_id uuid,
  email text not null,
  status text not null check (status in ('gesendet','fehler','uebersprungen')),
  fehler text,
  created_at timestamptz not null default now(),
  unique (kampagne_id, customer_id)
);

create index if not exists idx_newsletter_versand_kampagne on public.newsletter_versand (kampagne_id);

alter table public.newsletter_kampagnen enable row level security;
alter table public.newsletter_versand enable row level security;
insert into public.schema_migrationen (name, bemerkung)
values ('phase-248-newsletter', 'Newsletter mit Einwilligung und Abmeldung')
on conflict (name) do nothing;

-- ---- phase-249-vertraege ----
-- ============================================================
-- SCAFFOLD OS – Vertragsverwaltung (Kunden, Lieferanten/Dienstleister, Nachunternehmer, Mitarbeiter)
-- EINMALIG im Supabase SQL-Editor ausführen.
-- Zugriff nur über die API-Routen (Service Role). RLS an, bewusst keine Policies.
-- Verknüpfungen (kunde_id, nachunternehmer_id, mitarbeiter_id) sind einfache Verweise ohne Fremdschlüssel;
-- die API prüft, dass es den Eintrag gibt.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.vertraege (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vertrag_nr            integer GENERATED ALWAYS AS IDENTITY,
  art                   text NOT NULL CHECK (art IN ('kunde', 'lieferant', 'nachunternehmer', 'mitarbeiter')),
  titel                 text NOT NULL,
  partner_text          text,
  kunde_id              uuid,
  nachunternehmer_id    uuid,
  mitarbeiter_id        uuid,
  beginn                date,
  ende                  date,
  kuendigungsfrist_tage integer CHECK (kuendigungsfrist_tage IS NULL OR (kuendigungsfrist_tage >= 0 AND kuendigungsfrist_tage <= 3650)),
  verlaengerung_monate  integer CHECK (verlaengerung_monate IS NULL OR (verlaengerung_monate >= 1 AND verlaengerung_monate <= 120)),
  wert_eur              numeric(12,2) CHECK (wert_eur IS NULL OR wert_eur >= 0),
  notiz                 text,
  status                text NOT NULL DEFAULT 'aktiv' CHECK (status IN ('aktiv', 'gekuendigt', 'beendet')),
  gekuendigt_am         date,
  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vertrag_dokumente (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vertrag_id    uuid NOT NULL REFERENCES public.vertraege(id) ON DELETE CASCADE,
  file_name     text NOT NULL,
  file_type     text,
  size_bytes    bigint,
  storage_path  text NOT NULL,
  uploaded_by   uuid,
  bestaetigt_am timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.vertraege ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vertrag_dokumente ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_vertraege_ende ON public.vertraege(ende);
CREATE INDEX IF NOT EXISTS idx_vertraege_kunde ON public.vertraege(kunde_id);
CREATE INDEX IF NOT EXISTS idx_vertrag_dokumente_vertrag ON public.vertrag_dokumente(vertrag_id);
insert into public.schema_migrationen (name, bemerkung)
values ('phase-249-vertraege', 'Vertragsverwaltung mit Dokumenten')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- ---- phase-250-bautagebuch ----
-- Phase 250: Bautagebuch (ein Eintrag je Baustelle und Tag: Wetter, Anwesende, Tätigkeiten, Besonderheiten, Behinderungen, Fotos). Rein additiv.
-- Zugriff nur über die App (Service-Rolle). Gefahrlos mehrfach ausführbar.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler) und in jeder Kunden-Instanz.
create table if not exists public.bautagebuch (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  project_id uuid not null,
  datum date not null,
  wetter text,
  temperatur numeric(4,1),
  anwesende jsonb not null default '[]'::jsonb,   -- ["Name", …]
  taetigkeiten text,
  besonderheiten text,
  behinderungen text,
  fotos jsonb not null default '[]'::jsonb,       -- [Bild als data-URL]
  foto_anzahl integer not null default 0,         -- für die Liste, damit die Bilder nicht mitgeladen werden
  erstellt_von uuid,
  geaendert_von uuid
);
create unique index if not exists bautagebuch_projekt_datum_idx on public.bautagebuch (project_id, datum);
alter table public.bautagebuch enable row level security;
insert into public.schema_migrationen (name, bemerkung)
values ('phase-250-bautagebuch', 'Bautagebuch je Baustelle und Tag')
on conflict (name) do nothing;
notify pgrst, 'reload schema';

-- ---- phase-251-firma-bundesland ----
-- Phase 251: Bundesland des Betriebs (Einstellungen → Firmenprofil) für die gesetzlichen Feiertage. Leer = automatisch nach der PLZ. Rein additiv.
alter table public.company_settings add column if not exists bundesland text;
insert into public.schema_migrationen (name, bemerkung)
values ('phase-251-firma-bundesland', 'Bundesland des Betriebs für Feiertage')
on conflict (name) do nothing;
notify pgrst, 'reload schema';

-- ---- phase-252-zuschlaege ----
-- Phase 252: Zuschläge und Lohnausgleich je Betrieb (Einstellungen → Planung & Betrieb). Leer = alles aus. Rein additiv.
alter table public.company_settings add column if not exists zuschlaege jsonb;
insert into public.schema_migrationen (name, bemerkung)
values ('phase-252-zuschlaege', 'Zuschläge und Lohnausgleich je Betrieb')
on conflict (name) do nothing;
notify pgrst, 'reload schema';

-- ---- phase-253-textbausteine-bereich ----
-- Phase 253: Textbausteine je Bereich (Angebot, Bautagebuch). Rein additiv.
alter table public.textbausteine add column if not exists bereich text not null default 'angebot';
insert into public.schema_migrationen (name, bemerkung)
values ('phase-253-textbausteine-bereich', 'Textbausteine je Bereich (Angebot, Bautagebuch)')
on conflict (name) do nothing;
notify pgrst, 'reload schema';

-- Basis-Eintrag im Protokoll: Stand, mit dem diese Instanz angelegt wurde (Basis-Eintrag, damit spätere phase-N-Dateien eindeutig nachvollziehbar sind)
insert into public.schema_migrationen (name, bemerkung)
values ('kunden-schema-2026-12-28', 'Instanz aus supabase/kunden-schema.sql angelegt')
on conflict (name) do nothing;
