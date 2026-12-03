-- Phase 149: Lager-Buchungen über die API reparieren.
-- Fehler: buche_beleg() leert seine Arbeitstabelle mit "delete from _pos;" ohne WHERE. Die Datenbank-Schnittstelle (PostgREST, Erweiterung
-- pg-safeupdate) lehnt ein DELETE ohne WHERE ab: "DELETE requires a WHERE clause". Dadurch brach JEDE Lagerbuchung über die API ab
-- (auch "Rechnung erstellen und ausbuchen" im Materialverkauf).
-- Reparatur: die vorhandene Funktion unverändert übernehmen und nur diese eine Zeile ändern. Mehrfach ausführbar.

do $$
declare
  d text;
begin
  select pg_get_functiondef('public.buche_beleg(text,jsonb,uuid,uuid,text,text,uuid,uuid)'::regprocedure) into d;
  if d like '%delete from _pos;%' then
    execute replace(d, 'delete from _pos;', 'delete from _pos where true;');
  end if;
end $$;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-149-buche-beleg-where', 'buche_beleg: delete from _pos mit WHERE (pg-safeupdate)')
on conflict (name) do nothing;

-- Prüfung: steht die Reparatur in der Funktion?
select 'buche_beleg repariert' as eintrag,
       (select (prosrc like '%delete from _pos where true;%')::text from pg_proc where oid = 'public.buche_beleg(text,jsonb,uuid,uuid,text,text,uuid,uuid)'::regprocedure) as anzahl;
