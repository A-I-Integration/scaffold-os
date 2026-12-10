-- Phase 183: Mitarbeiter-Dokumente – neue Kategorie „a1“ (A1-Bescheinigung mit Ablaufdatum).
-- Rein additiv. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.employee_documents drop constraint if exists employee_documents_kategorie_check;
alter table public.employee_documents add constraint employee_documents_kategorie_check
  check (kategorie in ('personalien','lehrgang','g_untersuchung','fuehrerschein','sonstiges','vertrag','unterweisung','geschenk','a1'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-183-a1-bescheinigung', 'Mitarbeiter-Dokumente: Kategorie A1-Bescheinigung')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
