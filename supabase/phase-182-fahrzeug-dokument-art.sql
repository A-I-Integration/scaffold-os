-- Phase 182: Prüfungen & Fristen – Dokumente nach Art ablegen (Vertrag/Leasing, Versicherung).
-- Rein additiv. Leer = „Weitere Dokumente“ wie bisher. Im Supabase SQL Editor ausführen (mehrfaches Ausführen ist unschädlich).

alter table public.fahrzeug_dokumente add column if not exists art text;
alter table public.fahrzeug_dokumente drop constraint if exists fahrzeug_dokumente_art_check;
alter table public.fahrzeug_dokumente add constraint fahrzeug_dokumente_art_check check (art is null or art in ('vertrag', 'versicherung'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-182-fahrzeug-dokument-art', 'Prüfungen & Fristen: Dokumente als Vertrag/Leasing oder Versicherung ablegen')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
