-- Phase 231: Materialvermietung – Mietbeginn darf zunächst offen sein (nur Mietdauer in Wochen bekannt)
alter table public.material_rentals add column if not exists beginn_offen boolean not null default false;
alter table public.material_rentals add column if not exists mietdauer_wochen integer;
alter table public.material_rentals drop constraint if exists material_rentals_wochen_check;
alter table public.material_rentals add constraint material_rentals_wochen_check check (mietdauer_wochen is null or (mietdauer_wochen between 1 and 520));
notify pgrst, 'reload schema';

-- Kontrolle: muss 2 liefern
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'material_rentals' and column_name in ('beginn_offen', 'mietdauer_wochen');
