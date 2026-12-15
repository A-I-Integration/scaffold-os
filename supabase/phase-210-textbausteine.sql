-- Phase 210: Textbausteine fuer Angebotstexte
--  Eine Liste fertiger Absaetze (z. B. Hinweis zu qm-Angaben und Aufmass), die im Freien Angebot in Einleitung oder
--  Schlusstext eingefuegt werden. Pflege unter Datenpflege -> Textbausteine. Zugriff nur ueber die API-Route
--  /api/textbausteine (RLS aktiv, bewusst ohne Policies).
-- Mehrfach ausfuehrbar. In jedem Mandanten-Supabase-Projekt ausfuehren.

create table if not exists public.textbausteine (
  id uuid default gen_random_uuid() not null primary key,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  titel text not null,
  text text not null,
  sortierung integer not null default 0,
  is_active boolean not null default true
);

alter table public.textbausteine enable row level security;

-- Ein Startbaustein, nur wenn die Liste noch leer ist
insert into public.textbausteine (titel, text, sortierung)
select 'Aufmaß vor Ort (ATV 18451)', 'Die m²-Angaben sind ca.-Angaben. Ein genaues Aufmaß erfolgt vor Ort, welches zur Abrechnung dient (lt. neuer ATV 18451).', 1
where not exists (select 1 from public.textbausteine);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-210-textbausteine', 'Textbausteine fuer Angebotstexte')
on conflict (name) do nothing;

notify pgrst, 'reload schema';
