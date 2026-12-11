-- Phase 201: Kostenstelle (Büro oder Lager) beim Mitarbeiter im Personalstamm.
-- Rein additiv, mehrfaches Ausführen ist unschädlich. In Master UND jeder Kunden-Instanz ausführen.
alter table public.employee_personal add column if not exists kostenstelle text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'employee_personal_kostenstelle_check') then
    alter table public.employee_personal add constraint employee_personal_kostenstelle_check check (kostenstelle is null or kostenstelle in ('buero','lager'));
  end if;
end $$;

insert into public.schema_migrationen (name, bemerkung)
values ('phase-201-kostenstelle', 'Mitarbeiter: Kostenstelle Büro oder Lager im Personalstamm')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: muss 1 liefern
select count(*) as spalte_da from information_schema.columns
where table_schema = 'public' and table_name = 'employee_personal' and column_name = 'kostenstelle';
