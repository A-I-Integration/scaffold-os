-- Arbeitgeberdarlehen: Rate für einen Monat aussetzen (neue Art „aussetzung“ im Verlauf).
-- Je Mandant einmal ausführen (Demo und Spanier & Bichler). Mehrfaches Ausführen schadet nicht.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where contype = 'c' and conrelid = 'public.employee_darlehen_ereignisse'::regclass
      and pg_get_constraintdef(oid) like '%sondertilgung%'
  loop
    execute format('alter table public.employee_darlehen_ereignisse drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.employee_darlehen_ereignisse add constraint employee_darlehen_ereignisse_art_check
  check (art in ('aufstockung', 'sondertilgung', 'rate', 'zinssatz', 'aussetzung'));

insert into public.schema_migrationen (name, bemerkung)
values ('phase-212-darlehen-aussetzung', 'Arbeitgeberdarlehen: Rate aussetzen')
on conflict (name) do nothing;

select conname, pg_get_constraintdef(oid) from pg_constraint
where conrelid = 'public.employee_darlehen_ereignisse'::regclass and contype = 'c';
