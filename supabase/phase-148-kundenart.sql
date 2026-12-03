-- Phase 148: Kundenart (Baukunde / Materialkunde / Beides). Rein additiv, mehrfach ausführbar.
-- Vor dem Deploy der App im Supabase SQL-Editor ausführen.
-- Bestehende Kunden bleiben Baukunden (Standard 'bau'). Kunden, an die schon Material verkauft wurde, werden 'beides' bzw. 'material'.

alter table public.customers add column if not exists kundenart text not null default 'bau';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'customers_kundenart_check') then
    alter table public.customers add constraint customers_kundenart_check check (kundenart in ('bau', 'material', 'beides'));
  end if;
end $$;

-- Prüfung: Anzahl je Kundenart
select kundenart as eintrag, count(*)::text as anzahl from public.customers group by kundenart;
