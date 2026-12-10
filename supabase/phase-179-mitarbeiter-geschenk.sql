-- Phase 179: Mitarbeiter-Dokumente – Geschenk zum Geburtstag (Gutschein, Grußkarte, sichtbar ab Geburtstag).
-- Rein additiv. Neue Kategorie „geschenk“ und drei Felder je Dokument:
--   gutschein_code  Code des Gutscheins (wird auf der Karte im Zugang des Mitarbeiters angezeigt)
--   gruss           Text der Grußkarte
--   sichtbar_ab     ab diesem Tag sieht der Mitarbeiter das Geschenk (leer = sofort)
-- Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.employee_documents drop constraint if exists employee_documents_kategorie_check;
alter table public.employee_documents add constraint employee_documents_kategorie_check
  check (kategorie in ('personalien','lehrgang','g_untersuchung','fuehrerschein','sonstiges','vertrag','unterweisung','geschenk'));

alter table public.employee_documents add column if not exists gutschein_code text;
alter table public.employee_documents add column if not exists gruss text;
alter table public.employee_documents add column if not exists sichtbar_ab date;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-179-mitarbeiter-geschenk', 'Mitarbeiter-Dokumente: Geschenk zum Geburtstag mit Gutscheincode, Grußkarte und sichtbar ab')
on conflict (name) do nothing;
