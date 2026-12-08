-- ============================================================
-- Phase 159: Unternehmensdokumente (Handelsregister, Freistellung, Versicherungen, Gewerbeschein,
-- Handwerkskarte, Erlaubnis Luxemburg, Unbedenklichkeitsbescheinigungen, Lohnbuero ...) mit Ablaufdatum
-- Rein additiv. In Master UND jeder Kunden-Instanz einmal im Supabase SQL Editor ausfuehren.
-- Zugriff nur ueber die API (Admin + Disposition); die Dateien liegen im privaten Bucket company-documents.
-- ============================================================
create table if not exists firmen_dokumente (
  id uuid primary key default gen_random_uuid(),
  kategorie text not null check (kategorie in ('handelsregister','gewerbeschein','handwerkskarte','freistellung','versicherung','krankenkasse','bg','soka','lohnbuero','erlaubnis_luxemburg','sonstiges')),
  bezeichnung text not null,
  aussteller text,
  ausgestellt_am date,
  gueltig_bis date,
  file_path text,
  file_name text,
  notiz text,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table firmen_dokumente enable row level security;
create index if not exists idx_firmen_dokumente_kategorie on firmen_dokumente(kategorie);
create index if not exists idx_firmen_dokumente_gueltig on firmen_dokumente(gueltig_bis);

insert into storage.buckets (id, name, public)
values ('company-documents', 'company-documents', false)
on conflict (id) do update set public = false;
