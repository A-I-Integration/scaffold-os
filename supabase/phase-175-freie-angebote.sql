-- ============================================================
-- Phase 175: Freies Angebot (Angebot ohne Aufmaß: frei geschriebene Positionen, Pauschalen, Miete als Eventualposition)
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API (Admin + Disposition).
-- ============================================================
create table if not exists freie_angebote (
  id uuid primary key default gen_random_uuid(),
  nummer text not null,
  customer_id uuid references customers(id) on delete set null,
  project_id uuid references projects(id) on delete set null,
  objekt text,
  datum date not null default current_date,
  gueltig_bis date,
  sachbearbeiter text,
  einleitung text,
  positionen jsonb not null default '[]'::jsonb,
  schlusstext text,
  zahlungsbedingung text,
  ust_satz numeric(5,2) not null default 19 check (ust_satz >= 0 and ust_satz <= 30),
  netto numeric(14,2) not null default 0,
  status text not null default 'entwurf' check (status in ('entwurf','versendet','angenommen','abgelehnt')),
  versendet_am timestamptz,
  versendet_an text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table freie_angebote enable row level security;
create index if not exists idx_freie_angebote_customer on freie_angebote(customer_id);
create index if not exists idx_freie_angebote_project on freie_angebote(project_id);
create index if not exists idx_freie_angebote_nummer on freie_angebote(nummer);

insert into public.schema_migrationen (name, bemerkung)
values ('phase-175-freie-angebote', 'Freies Angebot: Positionen frei schreiben, Eventualpositionen, Umsatzsteuersatz, Versand')
on conflict (name) do nothing;
