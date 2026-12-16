-- Phase 213: Bereits angenommene freie Angebote: die zugehörige Baustelle auf Phase „Beauftragt“ setzen.
-- Bisher blieb die Baustelle bei „Anfrage“ stehen und erschien nicht unter den Projekten. Neu angenommene Angebote werden automatisch umgestellt.
-- Nur Baustellen, die noch in „Anfrage“ oder „Angebot“ stehen. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).
update public.projects
set dispo_phase = 'beauftragt'
where dispo_phase in ('anfrage', 'angebot')
  and id in (select project_id from public.freie_angebote where status = 'angenommen' and project_id is not null);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-213-angenommene-angebote-beauftragt', 'Angenommene freie Angebote: Baustelle auf Phase Beauftragt gesetzt')
on conflict (name) do nothing;
